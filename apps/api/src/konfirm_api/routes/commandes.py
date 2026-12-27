"""J05 : ce que l'écran Boutiques montre de la réception Shopify.

- dernières commandes reçues (mises à jour en temps réel par Supabase Realtime) ;
- produits reçus sans fiche (créés « à compléter » depuis une commande) ;
- journal des webhooks reçus, pour Paramètres.

Pays d'une commande (option B) : celui de son agence, sinon le marché unique de sa boutique ;
vide sinon (« pays inconnu » tant qu'aucune agence n'est choisie).
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from konfirm_db.droits import Droit

from konfirm_api.securite import Connexion, Membre, bd, exige_droit

routeur = APIRouter()

Bd = Annotated[Connexion, Depends(bd)]

# Pays d'une commande `c` : celui de son agence, sinon le marché unique de sa boutique.
PAYS_COMMANDE = (
    "coalesce((select m.code from agences a join marches m on m.id = a.marche_id"
    " where a.id = c.agence_id),"
    " (select min(m.code) from boutique_marches bm join marches m on m.id = bm.marche_id"
    " where bm.boutique_id = c.boutique_id having count(*) = 1))"
)


@routeur.get("/commandes/recentes")
async def commandes_recentes(
    membre: Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_VOIR))],
    cx: Bd,
    limite: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[dict[str, Any]]:
    curseur = await cx.execute(
        "select c.id, c.numero, c.statut::text as statut, c.motif, c.montant, c.unites,"  # noqa: S608 (texte fixe)
        " c.ville, c.recue_le, b.nom as boutique, p.nom as produit, p.a_completer,"
        " cl.nom as client, cl.telephone is not null as telephone_valide,"
        f" {PAYS_COMMANDE} as pays"
        " from commandes c join boutiques b on b.id = c.boutique_id"
        " join produits p on p.id = c.produit_id join clients cl on cl.id = c.client_id"
        " where b.organisation_id = %s order by c.recue_le desc limit %s",
        (membre.organisation_id, limite),
    )
    return await curseur.fetchall()


@routeur.get("/produits/a-completer")
async def produits_a_completer(
    membre: Annotated[Membre, Depends(exige_droit(Droit.PRODUITS_VOIR))], cx: Bd
) -> list[dict[str, Any]]:
    """La file « Produits reçus sans fiche »."""
    curseur = await cx.execute(
        "select p.id, p.nom, p.produit_shopify, p.prix_vente, p.cree_le, b.nom as boutique,"
        " (select count(*) from commandes c where c.produit_id = p.id)::int as commandes"
        " from produits p join boutiques b on b.id = p.boutique_id"
        " where b.organisation_id = %s and p.a_completer order by p.cree_le desc",
        (membre.organisation_id,),
    )
    return await curseur.fetchall()


@routeur.get("/shopify/journal")
async def journal_webhooks(
    membre: Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_VOIR))],
    cx: Bd,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[dict[str, Any]]:
    curseur = await cx.execute(
        "select w.id, w.sujet, w.doublons, w.recu_le, w.traite_le, b.nom as boutique"
        " from webhooks_recus w join boutiques b on b.id = w.boutique_id"
        " where b.organisation_id = %s order by w.recu_le desc limit %s",
        (membre.organisation_id, limite),
    )
    return await curseur.fetchall()
