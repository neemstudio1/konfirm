"""J07 : liste et fiche des commandes, changement de statut à la main, notes, saisie à la main.

- Le trajet (4 arrêts et les perdues) et les compteurs viennent de packages/chiffres ; une
  commande de test n'entre dans aucun compteur.
- Tout changement de statut passe par konfirm_db.commandes.changer_statut : l'historique est
  écrit dans la même transaction, avec l'auteur.
- Une commande ne se supprime jamais : aucune route ne le permet.
"""

from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from konfirm_chiffres.clients import (
    MOTIF_PAS_COMMANDE,
    Historique,
    niveau_risque,
    risque_client,
)
from konfirm_chiffres.commandes import ETAPES, trajet
from konfirm_db.commandes import MOTIFS, ChangementRefuse, changer_statut
from konfirm_db.droits import Droit
from konfirm_integrations.telephone import normaliser
from pydantic import BaseModel, Field

from konfirm_api.erreurs import traduire_erreurs_bd
from konfirm_api.routes.commandes import PAYS_COMMANDE
from konfirm_api.securite import Connexion, Membre, bd, exige_droit

routeur = APIRouter()

Bd = Annotated[Connexion, Depends(bd)]
Voir = Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_VOIR))]
Gerer = Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_GERER))]

PAR_PAGE = 30
# Étiquettes de la liste (prototype) : vues rapides, pas des chiffres.
GROS_PANIER = 30_000  # F, ou 2 unités et plus
SANS_REPONSE = timedelta(hours=24)
MOTIF_LISTE_NOIRE = "liste_noire"

LIGNES = (
    "select c.id, c.numero, c.origine::text as origine, c.statut::text as statut, c.motif,"  # noqa: S608 (texte fixe)
    " c.montant, c.unites, c.en_test, c.recue_le, c.livree_le, c.ville, c.adresse,"
    " c.reprise_en_main, c.boutique_id, b.nom as boutique, p.nom as produit,"
    " cl.nom as client, cl.telephone, coalesce(cl.telephone, cl.id::text) as cle_client,"
    f" {PAYS_COMMANDE} as pays"
    " from commandes c join boutiques b on b.id = c.boutique_id"
    " join produits p on p.id = c.produit_id join clients cl on cl.id = c.client_id"
    " where b.organisation_id = %(org)s"
)


async def _risques(cx: Connexion, org: UUID, cles: set[str]) -> dict[str, int | None]:
    """Risque de chaque client (par numéro, toutes boutiques), calculé par packages/chiffres."""
    if not cles:
        return {}
    curseur = await cx.execute(
        "select coalesce(cl.telephone, cl.id::text) as cle,"
        " count(c.id) filter (where not c.en_test)::int as commandes,"
        " count(c.id) filter (where not c.en_test and c.statut = 'livree')::int as livrees,"
        " count(c.id) filter (where not c.en_test and c.statut = 'refusee')::int as refusees,"
        " count(c.id) filter (where not c.en_test and c.statut <> 'refusee'"
        "   and c.motif = %(pc)s)::int as pas_commande"
        " from clients cl join boutiques b on b.id = cl.boutique_id"
        " left join commandes c on c.client_id = cl.id"
        " where b.organisation_id = %(org)s and coalesce(cl.telephone, cl.id::text) = any(%(cles)s)"
        " group by 1",
        {"org": org, "cles": list(cles), "pc": MOTIF_PAS_COMMANDE},
    )
    return {
        r["cle"]: risque_client(
            Historique(r["commandes"], r["livrees"], r["refusees"], r["pas_commande"])
        )
        for r in await curseur.fetchall()
    }


def _etiquettes(o: dict[str, Any], maintenant: datetime) -> list[str]:
    e = []
    if o["risque"] is not None and o["risque"] >= 60:
        e.append("risque")
    if o["statut"] in ("contactee", "injoignable") and maintenant - o["recue_le"] > SANS_REPONSE:
        e.append("sans_reponse")
    if o["montant"] >= GROS_PANIER or o["unites"] >= 2:
        e.append("gros_panier")
    return e


@routeur.get("/commandes")
async def liste_commandes(
    membre: Voir,
    cx: Bd,
    etape: Annotated[str | None, Query()] = None,
    statut: Annotated[str | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=80)] = None,
    risque: Annotated[Literal["faible", "moyen", "eleve"] | None, Query()] = None,
    etiquette: Annotated[Literal["risque", "sans_reponse", "gros_panier"] | None, Query()] = None,
    tri: Annotated[Literal["recentes", "anciennes", "montant"], Query()] = "recentes",
    page: Annotated[int, Query(ge=0)] = 0,
    tout: bool = False,
) -> dict[str, Any]:
    """La liste filtrée, le trajet (compteurs par étape et par statut) et les étiquettes.

    Les compteurs suivent la recherche et le risque, pas l'étape choisie ; ils excluent les
    commandes de test. `tout=true` renvoie toutes les lignes (export CSV).
    """
    if etape is not None and etape not in ETAPES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Étape inconnue")
    params: dict[str, Any] = {"org": membre.organisation_id}
    filtre = ""
    if q and q.strip():
        texte = q.strip()
        params["motif"] = f"%{texte}%"
        chiffres = "".join(ch for ch in texte if ch.isdigit())
        params["chiffres"] = f"%{chiffres}%" if len(chiffres) >= 3 else "-"
        filtre = (
            " and (c.numero ilike %(motif)s or cl.nom ilike %(motif)s or c.ville ilike %(motif)s"
            " or c.adresse ilike %(motif)s or p.nom ilike %(motif)s"
            " or cl.telephone like %(chiffres)s)"
        )
    ordre = {
        "recentes": " order by c.recue_le desc",
        "anciennes": " order by c.recue_le",
        "montant": " order by c.montant desc, c.recue_le desc",
    }[tri]
    curseur = await cx.execute(LIGNES + filtre + ordre, params)
    lignes = await curseur.fetchall()
    risques = await _risques(cx, membre.organisation_id, {o["cle_client"] for o in lignes})
    maintenant = datetime.now(UTC)
    base = []
    for o in lignes:
        o["risque"] = risques.get(o["cle_client"])
        o["etiquettes"] = _etiquettes(o, maintenant)
        if risque is None or niveau_risque(o["risque"]) == risque:
            base.append(o)
    reelles = [o for o in base if not o["en_test"]]
    par_statut: dict[str, tuple[int, int]] = {}
    for o in reelles:
        n, m = par_statut.get(o["statut"], (0, 0))
        par_statut[o["statut"]] = (n + 1, m + o["montant"])
    etiquettes = {
        e: sum(1 for o in base if e in o["etiquettes"])
        for e in ("risque", "sans_reponse", "gros_panier")
    }
    liste = base
    if etape is not None:
        liste = [o for o in liste if o["statut"] in ETAPES[etape]]
    if statut is not None:
        liste = [o for o in liste if o["statut"] == statut]
    if etiquette is not None:
        liste = [o for o in liste if etiquette in o["etiquettes"]]
    lignes_page = liste if tout else liste[page * PAR_PAGE : (page + 1) * PAR_PAGE]
    return {
        "commandes": [{k: v for k, v in o.items() if k != "cle_client"} for o in lignes_page],
        "total": len(liste),
        "par_page": PAR_PAGE,
        "trajet": trajet(par_statut),
        "par_statut": {s: n for s, (n, _) in par_statut.items()},
        "commandes_reelles": len(reelles),
        "tests": len(base) - len(reelles),
        "etiquettes": etiquettes,
        "etapes": ETAPES,
    }


@routeur.get("/commandes/motifs")
async def motifs(membre: Voir) -> dict[str, str]:
    return MOTIFS


@routeur.get("/commandes/{commande_id}")
async def fiche_commande(commande_id: UUID, membre: Voir, cx: Bd) -> dict[str, Any]:
    curseur = await cx.execute(
        LIGNES + " and c.id = %(id)s",
        {"org": membre.organisation_id, "id": commande_id},
    )
    o = await curseur.fetchone()
    if o is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Commande introuvable")
    o["risque"] = (await _risques(cx, membre.organisation_id, {o["cle_client"]})).get(
        o["cle_client"]
    )
    if o["pays"]:
        marche = await (
            await cx.execute(
                "select nom, fuseau from marches where organisation_id = %s and code = %s",
                (membre.organisation_id, o["pays"]),
            )
        ).fetchone()
        o["marche"] = marche
    historique = await cx.execute(
        "select h.id, h.ancien::text as ancien, h.nouveau::text as nouveau, h.motif,"
        " h.par::text as par, h.cree_le, coalesce(u.nom, u.email) as membre"
        " from historique_statuts h left join membres m on m.id = h.membre_id"
        " left join utilisateurs u on u.id = m.utilisateur_id"
        " where h.commande_id = %s order by h.cree_le, h.id",
        (commande_id,),
    )
    o["historique"] = await historique.fetchall()
    notes = await cx.execute(
        "select n.id, n.texte, n.cree_le, coalesce(u.nom, u.email) as auteur"
        " from notes_commande n left join membres m on m.id = n.auteur_id"
        " left join utilisateurs u on u.id = m.utilisateur_id"
        " where n.commande_id = %s order by n.cree_le",
        (commande_id,),
    )
    o["notes"] = await notes.fetchall()
    autres = await cx.execute(
        "select c.id, c.numero, c.statut::text as statut, c.montant, p.nom as produit"
        " from commandes c join clients cl on cl.id = c.client_id"
        " join boutiques b on b.id = c.boutique_id join produits p on p.id = c.produit_id"
        " where b.organisation_id = %s and cl.telephone = %s and c.id <> %s"
        " order by c.recue_le desc limit 20",
        (membre.organisation_id, o["telephone"], commande_id),
    )
    o["autres_commandes"] = await autres.fetchall() if o["telephone"] else []
    del o["cle_client"]
    return o


class ChangementStatut(BaseModel):
    ids: list[UUID] = Field(min_length=1, max_length=200)
    statut: str
    motif: str | None = None


@routeur.post("/commandes/statut")
async def changer(corps: ChangementStatut, membre: Gerer, cx: Bd) -> dict[str, int]:
    """Changement de statut à la main, pour une commande ou une sélection."""
    try:
        changees = await changer_statut(cx, corps.ids, corps.statut, corps.motif, "humain")
    except ChangementRefuse as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    return {"modifiees": len(changees)}


class NouvelleNote(BaseModel):
    texte: str = Field(min_length=1, max_length=2000)


@routeur.post("/commandes/{commande_id}/notes", status_code=status.HTTP_201_CREATED)
async def ajouter_note(
    commande_id: UUID, corps: NouvelleNote, membre: Gerer, cx: Bd
) -> dict[str, Any]:
    texte = corps.texte.strip()
    if not texte:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "La note est vide")
    async with traduire_erreurs_bd():
        ligne = await (
            await cx.execute(
                "insert into notes_commande (commande_id, texte)"
                " select c.id, %s from commandes c join boutiques b on b.id = c.boutique_id"
                " where c.id = %s and b.organisation_id = %s returning id",
                (texte, commande_id, membre.organisation_id),
            )
        ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Commande introuvable")
    return {"id": str(ligne["id"])}


class CommandeModifiee(BaseModel):
    reprise_en_main: bool


@routeur.patch("/commandes/{commande_id}")
async def modifier_commande(
    commande_id: UUID, corps: CommandeModifiee, membre: Gerer, cx: Bd
) -> dict[str, bool]:
    """« Reprendre la main » : l'agent n'écrit plus au client tant qu'un humain la garde."""
    ligne = await (
        await cx.execute(
            "update commandes c set reprise_en_main = %s from boutiques b"
            " where b.id = c.boutique_id and c.id = %s and b.organisation_id = %s returning c.id",
            (corps.reprise_en_main, commande_id, membre.organisation_id),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Commande introuvable")
    return {"ok": True}


@routeur.get("/produits")
async def produits_d_une_boutique(
    membre: Annotated[Membre, Depends(exige_droit(Droit.PRODUITS_VOIR))],
    cx: Bd,
    boutique_id: UUID,
) -> list[dict[str, Any]]:
    """Produits proposés pour une commande saisie à la main (sauf les produits rejetés)."""
    curseur = await cx.execute(
        "select p.id, p.nom, p.prix_vente, p.phase::text as phase from produits p"
        " join boutiques b on b.id = p.boutique_id"
        " where b.organisation_id = %s and p.boutique_id = %s and p.phase <> 'rejete'"
        " order by p.nom",
        (membre.organisation_id, boutique_id),
    )
    return await curseur.fetchall()


class CommandeManuelle(BaseModel):
    boutique_id: UUID
    produit_id: UUID
    telephone: str = Field(min_length=6, max_length=30)
    nom: str | None = Field(default=None, max_length=120)
    adresse: str | None = Field(default=None, max_length=300)
    ville: str | None = Field(default=None, max_length=80)
    unites: int = Field(default=1, ge=1, le=99)
    montant: int = Field(ge=0, le=100_000_000)


@routeur.post("/commandes", status_code=status.HTTP_201_CREATED)
async def saisir_commande(corps: CommandeManuelle, membre: Gerer, cx: Bd) -> dict[str, str]:
    """Commande saisie à la main (prise au téléphone…) : même trajet que les autres."""
    boutique = await (
        await cx.execute(
            "select b.id, array_remove(array_agg(m.code), null) as pays from boutiques b"
            " left join boutique_marches bm on bm.boutique_id = b.id"
            " left join marches m on m.id = bm.marche_id"
            " where b.id = %s and b.organisation_id = %s group by b.id",
            (corps.boutique_id, membre.organisation_id),
        )
    ).fetchone()
    if boutique is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Boutique introuvable")
    telephone = normaliser(corps.telephone, boutique["pays"])
    if telephone is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Numéro invalide : écris-le avec son indicatif (+225…)"
            " ou choisis les pays de la boutique",
        )
    produit = await (
        await cx.execute(
            "select phase::text as phase from produits where id = %s and boutique_id = %s",
            (corps.produit_id, corps.boutique_id),
        )
    ).fetchone()
    if produit is None or produit["phase"] == "rejete":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Produit introuvable")
    nom = corps.nom.strip() if corps.nom and corps.nom.strip() else None
    async with traduire_erreurs_bd():
        client = await (
            await cx.execute(
                "insert into clients (boutique_id, telephone, nom) values (%s, %s, %s)"
                " on conflict (boutique_id, telephone) do nothing returning id",
                (corps.boutique_id, telephone, nom),
            )
        ).fetchone()
        if client is None:
            client = await (
                await cx.execute(
                    "select id from clients where boutique_id = %s and telephone = %s",
                    (corps.boutique_id, telephone),
                )
            ).fetchone()
        bloque = await (
            await cx.execute(
                "select 1 from liste_noire where organisation_id = %s and telephone = %s",
                (membre.organisation_id, telephone),
            )
        ).fetchone()
        statut, motif = ("a_traiter", MOTIF_LISTE_NOIRE) if bloque else ("nouvelle", None)
        ligne = await (
            await cx.execute(
                "insert into commandes (boutique_id, origine, produit_id, client_id, adresse,"
                " ville, unites, montant, statut, motif, en_test, recue_le)"
                " values (%s, 'manuelle', %s, %s, %s, %s, %s, %s, %s, %s, %s, now()) returning id",
                (
                    corps.boutique_id,
                    corps.produit_id,
                    client["id"] if client else None,
                    corps.adresse,
                    corps.ville,
                    corps.unites,
                    corps.montant,
                    statut,
                    motif,
                    produit["phase"] == "test",
                ),
            )
        ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Commande non créée")
    return {"id": str(ligne["id"])}
