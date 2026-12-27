"""Import de l'historique Shopify d'une boutique, agrégé en historique_commandes_jour.

Page par page (50 commandes). Chaque page est comptée et le curseur avancé dans la même
transaction : après une coupure, l'import repart de la dernière page enregistrée et ne compte
rien deux fois. Au premier lancement d'un import (curseur vide), sa période est d'abord vidée :
relancer remplace, sans doublon.

- Limite de débit Shopify : on attend le temps annoncé, puis on reprend la même page.
- Jeton : renouvelé avant chaque page s'il expire bientôt (packages/integrations).
- Commandes de test (Shopify, ou produit principal en phase « test ») : non comptées.
- Produit inconnu : créé « à compléter », comme pour une commande reçue par webhook.
- Commande sans produit Shopify (article personnalisé) : non attribuable, non comptée ; le
  nombre est journalisé.
"""

import asyncio
import logging
from collections import Counter
from collections.abc import Awaitable, Callable
from datetime import datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import psycopg
from konfirm_chiffres.devises import DEVISES_FCFA, en_francs
from konfirm_integrations.chiffrement import Coffre
from konfirm_integrations.shopify import historique
from konfirm_integrations.shopify.admin import Ralenti
from konfirm_integrations.shopify.jetons import BoutiqueAReconnecter, jeton_valide
from konfirm_integrations.shopify.oauth import Appli, EchecShopify
from psycopg.rows import DictRow, dict_row

journal = logging.getLogger("konfirm.historique")

Connexion = psycopg.AsyncConnection[DictRow]
Dormir = Callable[[float], Awaitable[None]]

PAYS_INCONNU = "XX"
ATTENTE_MAX = 60.0


class ImportIntrouvable(Exception):
    """L'import n'est pas (encore) visible : la tâche sera rejouée."""


async def importer_depuis_file(url_bd: str, appli: Appli, coffre: Coffre, import_id: str) -> str:
    async with (
        await psycopg.AsyncConnection.connect(url_bd, row_factory=dict_row) as cx,
        httpx.AsyncClient() as http,
    ):
        return await importer(cx, http, appli, coffre, UUID(import_id))


async def _erreur(cx: Connexion, import_id: UUID, message: str) -> str:
    async with cx.transaction():
        await cx.execute(
            "update imports_shopify set etat = 'erreur', erreur = %s where id = %s",
            (message[:300], import_id),
        )
    journal.warning("import %s en erreur : %s", import_id, message)
    return "erreur"


async def _commencer(cx: Connexion, import_id: UUID) -> dict[str, Any] | None:
    """Passe l'import en cours ; vide sa période au tout premier lancement."""
    async with cx.transaction():
        ligne = await (
            await cx.execute(
                "select i.id, i.boutique_id, i.du, i.au, i.etat::text as etat, i.curseur,"
                " i.lignes, i.total, o.fuseau from imports_shopify i"
                " join boutiques b on b.id = i.boutique_id"
                " join organisations o on o.id = b.organisation_id"
                " where i.id = %s for update of i",
                (import_id,),
            )
        ).fetchone()
        if ligne is None:
            raise ImportIntrouvable(str(import_id))
        if ligne["etat"] not in ("en_attente", "en_cours"):
            return None  # fini, ou en erreur en attendant « Relancer »
        if ligne["curseur"] is None and ligne["lignes"] == 0:
            await cx.execute(
                "delete from historique_commandes_jour h using produits p"
                " where p.id = h.produit_id and p.boutique_id = %s"
                " and h.jour between %s and %s",
                (ligne["boutique_id"], ligne["du"], ligne["au"]),
            )
        await cx.execute(
            "update imports_shopify set etat = 'en_cours', erreur = null where id = %s",
            (import_id,),
        )
    return ligne


async def _produit(
    cx: Connexion, boutique_id: UUID, ligne: historique.LigneHistorique
) -> dict[str, Any]:
    prix = (
        en_francs(ligne.prix) if ligne.prix is not None and ligne.devise in DEVISES_FCFA else None
    )
    await cx.execute(
        "insert into produits (boutique_id, produit_shopify, nom, prix_vente, a_completer, phase)"
        " values (%s, %s, %s, %s, true, 'catalogue')"
        " on conflict (boutique_id, produit_shopify) do nothing",
        (boutique_id, ligne.produit_shopify, ligne.titre or "Produit Shopify", prix),
    )
    produit = await (
        await cx.execute(
            "select id, phase::text as phase from produits"
            " where boutique_id = %s and produit_shopify = %s",
            (boutique_id, ligne.produit_shopify),
        )
    ).fetchone()
    if produit is None:
        raise LookupError("produit introuvable après création")
    return produit


async def _enregistrer_page(
    cx: Connexion, imp: dict[str, Any], curseur_attendu: str | None, page: historique.Page
) -> bool:
    """Compte la page et avance le curseur, en une transaction. False si un autre worker
    a déjà enregistré cette page (le curseur a bougé)."""
    fuseau = ZoneInfo(imp["fuseau"])
    async with cx.transaction():
        etat = await (
            await cx.execute(
                "select curseur, etat::text as etat from imports_shopify where id = %s for update",
                (imp["id"],),
            )
        ).fetchone()
        if etat is None or etat["etat"] != "en_cours" or etat["curseur"] != curseur_attendu:
            return False
        comptes: Counter[tuple[UUID, Any, str]] = Counter()
        sans_produit = 0
        for commande in page.commandes:
            if commande.test:
                continue
            principale = next((li for li in commande.lignes if li.produit_shopify), None)
            if principale is None:
                sans_produit += 1
                continue
            produit = await _produit(cx, imp["boutique_id"], principale)
            if produit["phase"] == "test":
                continue
            jour = commande.creee_le.astimezone(fuseau).date()
            if not imp["du"] <= jour <= imp["au"]:
                continue
            comptes[(produit["id"], jour, commande.pays or PAYS_INCONNU)] += 1
        for (produit_id, jour, pays), nombre in comptes.items():
            await cx.execute(
                "insert into historique_commandes_jour (produit_id, jour, pays, commandes)"
                " values (%s, %s, %s, %s) on conflict (produit_id, jour, pays)"
                " do update set commandes = historique_commandes_jour.commandes"
                " + excluded.commandes",
                (produit_id, jour, pays, nombre),
            )
        await cx.execute(
            "update imports_shopify set curseur = %s, lignes = lignes + %s,"
            " etat = case when %s then 'fini'::etat_import else etat end where id = %s",
            (page.suivant, len(page.commandes), page.suivant is None, imp["id"]),
        )
    if sans_produit:
        journal.info("import %s : %s commandes sans produit Shopify", imp["id"], sans_produit)
    return True


async def importer(
    cx: Connexion,
    http: httpx.AsyncClient,
    appli: Appli,
    coffre: Coffre,
    import_id: UUID,
    dormir: Dormir = asyncio.sleep,
) -> str:
    """Importe jusqu'à la fin ; renvoie « fini », « erreur » ou « rien_a_faire »."""
    imp = await _commencer(cx, import_id)
    if imp is None:
        return "rien_a_faire"
    fuseau = ZoneInfo(imp["fuseau"])
    debut = datetime.combine(imp["du"], time(), fuseau)
    fin = datetime.combine(imp["au"] + timedelta(days=1), time(), fuseau)
    curseur: str | None = imp["curseur"]
    total_connu = imp["total"] is not None
    while True:
        # L'exception est attrapée dans la transaction : la boutique passée « à reconnecter »
        # par jeton_valide doit être enregistrée, pas annulée avec l'erreur.
        async with cx.transaction():
            try:
                domaine, jeton = await jeton_valide(cx, http, appli, coffre, imp["boutique_id"])
            except BoutiqueAReconnecter:
                domaine = jeton = ""
        if not jeton:
            return await _erreur(cx, import_id, "Boutique à reconnecter")
        if not total_connu:
            total = await historique.compter(http, domaine, jeton, debut, fin)
            async with cx.transaction():
                await cx.execute(
                    "update imports_shopify set total = %s where id = %s", (total, import_id)
                )
            total_connu = True
        try:
            page = await historique.lire_page(http, domaine, jeton, debut, fin, curseur)
        except Ralenti as r:
            await dormir(min(r.attente, ATTENTE_MAX))
            continue
        except EchecShopify as e:
            return await _erreur(cx, import_id, str(e))
        if not await _enregistrer_page(cx, imp, curseur, page):
            return "pris_ailleurs"
        if page.suivant is None:
            journal.info("import %s fini", import_id)
            return "fini"
        curseur = page.suivant
