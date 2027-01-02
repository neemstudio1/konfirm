"""Ingestion d'une commande Shopify (webhooks orders/create, orders/updated, orders/cancelled).

Tout se fait dans une seule transaction, sur une connexion du serveur :
- téléphone normalisé en E.164 ; s'il est mal formé, la commande est créée quand même, en
  « à traiter » avec le motif « numero_invalide » ;
- client créé ou rattaché (unique par boutique et téléphone) ;
- produit reconnu par son n° Shopify dans la boutique ; inconnu, il est créé « à compléter »
  (file « Produits reçus sans fiche ») ;
- commande et lignes créées, ou mises à jour (modifiée, annulée) sans jamais revenir en arrière ;
- numéro en liste noire de l'organisation (J06) : la nouvelle commande est marquée suspecte
  (« à traiter », motif « liste_noire ») et ne recevra aucun message automatique.

Pays (option B, validée le 25 déc.) : il n'est pas stocké sur la commande. Il vient du marché
unique de la boutique, ou plus tard de l'agence choisie. Les pays de la boutique servent ici à
lire un numéro écrit sans indicatif, en commençant par le pays de l'adresse de livraison.
"""

import logging
from decimal import Decimal
from typing import Any
from uuid import UUID

import psycopg
from konfirm_chiffres.devises import DEVISES_FCFA, en_francs
from konfirm_integrations.shopify.commandes import CommandeIllisible, CommandeLue, lire_commande
from konfirm_integrations.telephone import masquer, normaliser
from psycopg.rows import DictRow

from konfirm_workers.bd import connexion

journal = logging.getLogger("konfirm.ingestion")

Connexion = psycopg.AsyncConnection[DictRow]

MOTIF_NUMERO_INVALIDE = "numero_invalide"
MOTIF_ANNULEE_SHOPIFY = "annulee_sur_shopify"
MOTIF_LISTE_NOIRE = "liste_noire"
# Une commande déjà livrée ou refusée ne revient pas à « annulée » depuis Shopify.
FINIES = {"livree", "refusee", "annulee"}


class CommandeEnConcurrence(Exception):
    """Deux webhooks de la même commande en même temps : la tâche sera rejouée."""


async def ingerer_depuis_file(
    url_bd: str, webhook: int, boutique_id: str, sujet: str, commande: dict[str, Any]
) -> str:
    async with connexion(url_bd, autocommit=False) as cx:
        return await ingerer(cx, UUID(boutique_id), webhook, sujet, commande)


async def _marquer_traite(cx: Connexion, webhook: int | None) -> None:
    if webhook is not None:
        await cx.execute("update webhooks_recus set traite_le = now() where id = %s", (webhook,))


async def _une(cx: Connexion, requete: Any, params: tuple[Any, ...]) -> dict[str, Any]:
    ligne = await (await cx.execute(requete, params)).fetchone()
    if ligne is None:
        raise LookupError("aucune ligne renvoyée")
    return ligne


def _ordre_des_pays(codes: list[str], pays_adresse: str | None) -> list[str]:
    if pays_adresse in codes:
        return [pays_adresse, *(c for c in codes if c != pays_adresse)]
    return codes


async def ingerer(
    cx: Connexion, boutique_id: UUID, webhook: int | None, sujet: str, corps: dict[str, Any]
) -> str:
    """Renvoie un court bilan (« creee », « mise_a_jour »…), sans aucune donnée personnelle."""
    try:
        lue = lire_commande(corps)
    except CommandeIllisible:
        async with cx.transaction():
            await _marquer_traite(cx, webhook)
        journal.warning("webhook %s illisible (%s) : ignoré", webhook, sujet)
        return "illisible"

    async with cx.transaction():
        bilan = await _appliquer(cx, boutique_id, lue)
        await _marquer_traite(cx, webhook)
    return bilan


async def _appliquer(cx: Connexion, boutique_id: UUID, lue: CommandeLue) -> str:
    marches = await (
        await cx.execute(
            "select m.code, m.devise, m.taux_vers_xof from boutique_marches bm"
            " join marches m on m.id = bm.marche_id where bm.boutique_id = %s order by m.code",
            (boutique_id,),
        )
    ).fetchall()
    existante = await (
        await cx.execute(
            "select id, client_id, produit_id, statut::text as statut, motif, shopify_modifiee_le"
            " from commandes where boutique_id = %s and shopify_id = %s for update",
            (boutique_id, lue.shopify_id),
        )
    ).fetchone()
    if (
        existante is not None
        and existante["shopify_modifiee_le"] is not None
        and lue.modifiee_le is not None
        and lue.modifiee_le <= existante["shopify_modifiee_le"]
    ):
        return "deja_a_jour"  # webhook en retard : une version plus récente est déjà là

    # Montants en F CFA ; une autre devise est convertie au taux du marché qui l'utilise.
    devise: str | None = None
    taux: Decimal | None = None
    if lue.devise not in DEVISES_FCFA:
        devise = lue.devise
        taux = next((m["taux_vers_xof"] for m in marches if m["devise"] == lue.devise), None)
        if taux is None:
            journal.warning("boutique %s : devise %s sans marché, taux 1", boutique_id, devise)
    facteur = taux if taux is not None else Decimal(1)
    montant = en_francs(lue.total, facteur)
    montant_local = en_francs(lue.total) if devise else None

    # Téléphone et client.
    pays = _ordre_des_pays([m["code"] for m in marches], lue.pays_adresse)
    telephone = next((t for t in (normaliser(b, pays) for b in lue.telephones) if t), None)
    if telephone is not None:
        client = await _une(
            cx,
            "insert into clients (boutique_id, telephone, nom, villes) values (%s, %s, %s, %s)"
            " on conflict (boutique_id, telephone) do update set"
            "  nom = coalesce(clients.nom, excluded.nom),"
            "  villes = case when excluded.villes <@ clients.villes then clients.villes"
            "                else clients.villes || excluded.villes end"
            " returning id",
            (boutique_id, telephone, lue.nom_client, [lue.ville] if lue.ville else []),
        )
        client_id = client["id"]
    elif existante is not None:
        client_id = existante["client_id"]
    else:
        journal.info("commande %s : numéro invalide", lue.shopify_id)
        client = await _une(
            cx,
            "insert into clients (boutique_id, nom, villes) values (%s, %s, %s) returning id",
            (boutique_id, lue.nom_client, [lue.ville] if lue.ville else []),
        )
        client_id = client["id"]

    # Produits : reconnus par leur n° Shopify, sinon créés « à compléter ».
    produit_principal: dict[str, Any] | None = None
    for ligne in lue.lignes:
        if ligne.produit_shopify is None:
            continue
        await cx.execute(
            "insert into produits (boutique_id, produit_shopify, nom, prix_vente, a_completer,"
            " phase) values (%s, %s, %s, %s, true, 'catalogue')"
            " on conflict (boutique_id, produit_shopify) do nothing",
            (
                boutique_id,
                ligne.produit_shopify,
                ligne.titre or "Produit Shopify",
                en_francs(ligne.prix_unitaire, facteur),
            ),
        )
        produit = await _une(
            cx,
            "select id, phase::text as phase from produits"
            " where boutique_id = %s and produit_shopify = %s",
            (boutique_id, ligne.produit_shopify),
        )
        produit_principal = produit_principal or produit
    if produit_principal is None:
        if existante is not None:
            produit_principal = await _une(
                cx,
                "select id, phase::text as phase from produits where id = %s",
                (existante["produit_id"],),
            )
        else:  # aucune ligne liée à un produit Shopify (article personnalisé)
            titre = next((li.titre for li in lue.lignes if li.titre), None)
            produit_principal = await _une(
                cx,
                "insert into produits (boutique_id, nom, a_completer, phase)"
                " values (%s, %s, true, 'catalogue') returning id, phase::text as phase",
                (boutique_id, titre or "Produit sans n° Shopify"),
            )

    unites = sum(li.unites for li in lue.lignes) or 1
    champs = {
        "numero": lue.numero,
        "produit_id": produit_principal["id"],
        "client_id": client_id,
        "adresse": lue.adresse,
        "ville": lue.ville,
        "unites": unites,
        "montant": montant,
        "montant_local": montant_local,
        "devise": devise,
        "taux": taux,
        "utm_source": lue.utm_source,
        "utm_campaign": lue.utm_campaign,
        "shopify_modifiee_le": lue.modifiee_le,
    }

    if existante is None:
        en_liste_noire = telephone is not None and (
            await (
                await cx.execute(
                    "select 1 from liste_noire l join boutiques b"
                    " on b.organisation_id = l.organisation_id"
                    " where b.id = %s and l.telephone = %s",
                    (boutique_id, telephone),
                )
            ).fetchone()
            is not None
        )
        if lue.annulee:
            statut, motif = "annulee", MOTIF_ANNULEE_SHOPIFY
        elif en_liste_noire:
            statut, motif = "a_traiter", MOTIF_LISTE_NOIRE
        elif telephone is None:
            statut, motif = "a_traiter", MOTIF_NUMERO_INVALIDE
        else:
            statut, motif = "nouvelle", None
        colonnes = {
            **champs,
            "boutique_id": boutique_id,
            "shopify_id": lue.shopify_id,
            "recue_le": lue.recue_le,
            "statut": statut,
            "motif": motif,
            "en_test": produit_principal["phase"] == "test",
        }
        noms = ", ".join(colonnes)
        trous = ", ".join(["%s"] * len(colonnes))
        cree = await (
            await cx.execute(
                f"insert into commandes ({noms}) values ({trous})"  # noqa: S608 (noms fixes)
                " on conflict (boutique_id, shopify_id) do nothing returning id",
                tuple(colonnes.values()),
            )
        ).fetchone()
        if cree is None:
            raise CommandeEnConcurrence(lue.shopify_id)
        commande_id = cree["id"]
        bilan = "creee"
    else:
        statut, motif = existante["statut"], existante["motif"]
        if lue.annulee and statut not in FINIES:
            statut, motif = "annulee", MOTIF_ANNULEE_SHOPIFY
        elif telephone is not None and motif == MOTIF_NUMERO_INVALIDE and statut == "a_traiter":
            statut, motif = "nouvelle", None
        colonnes = {**champs, "statut": statut, "motif": motif}
        affectations = ", ".join(f"{c} = %s" for c in colonnes)
        await cx.execute(
            f"update commandes set {affectations} where id = %s",  # noqa: S608 (noms fixes)
            (*colonnes.values(), existante["id"]),
        )
        commande_id = existante["id"]
        # Les lignes suivent la dernière version Shopify (articles ajoutés ou retirés).
        await cx.execute("delete from lignes_commande where commande_id = %s", (commande_id,))
        bilan = (
            "annulee" if statut == "annulee" and existante["statut"] != "annulee" else "mise_a_jour"
        )

    for ligne in lue.lignes:
        await cx.execute(
            "insert into lignes_commande (commande_id, produit_shopify, variante_shopify, titre,"
            " unites, prix_unitaire) values (%s, %s, %s, %s, %s, %s)",
            (
                commande_id,
                ligne.produit_shopify,
                ligne.variante_shopify,
                ligne.titre,
                ligne.unites,
                en_francs(ligne.prix_unitaire, facteur),
            ),
        )
    journal.info("commande %s %s (tél. %s)", lue.shopify_id, bilan, masquer(telephone))
    return bilan
