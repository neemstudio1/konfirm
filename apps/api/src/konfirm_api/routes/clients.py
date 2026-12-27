"""J06 : écran Clients, score et liste noire partagée dans l'organisation.

Un client = un numéro de téléphone, toutes boutiques confondues (un client sans numéro valide
reste seul, repéré par son identifiant). Le score se calcule à la lecture (packages/chiffres) ;
il n'est jamais stocké. La liste noire est par numéro, pour toute l'organisation : plusieurs
membres peuvent signaler le même numéro, chacun avec son motif.
"""

import re
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from konfirm_chiffres.clients import (
    MOTIF_PAS_COMMANDE,
    Historique,
    risque_client,
    score_client,
    segments,
)
from konfirm_db.droits import Droit
from konfirm_integrations.telephone import masquer
from pydantic import BaseModel, Field

from konfirm_api.routes.commandes import PAYS_COMMANDE
from konfirm_api.securite import Connexion, Membre, bd, exige_droit, journaliser

routeur = APIRouter()

Bd = Annotated[Connexion, Depends(bd)]
E164 = re.compile(r"^\+[1-9][0-9]{6,14}$")
SEGMENTS = {"fidele", "a_surveiller", "bloque"}

# Compteurs par client (hors commandes de test), regroupés ensuite par numéro.
COMPTEURS = (  # PAYS_COMMANDE est un texte fixe
    "select coalesce(cl.telephone, cl.id::text) as cle, cl.telephone, cl.nom, b.nom as boutique,"  # noqa: S608
    " count(c.id) filter (where not c.en_test)::int as commandes,"
    " count(c.id) filter (where not c.en_test and c.statut = 'livree')::int as livrees,"
    " count(c.id) filter (where not c.en_test and c.statut = 'refusee')::int as refusees,"
    " count(c.id) filter (where not c.en_test and c.statut <> 'refusee'"
    "   and c.motif = %(pas_commande)s)::int as pas_commande,"
    " coalesce(sum(c.montant) filter (where not c.en_test and c.statut = 'livree'), 0)::bigint"
    "   as encaisse,"
    " max(c.recue_le) as derniere,"
    " (array_agg(c.id order by c.recue_le desc) filter (where c.id is not null))[1]"
    "   as derniere_id,"
    " (array_agg(c.numero order by c.recue_le desc) filter (where c.id is not null))[1]"
    "   as derniere_numero,"
    f" (array_agg({PAYS_COMMANDE} order by c.recue_le desc)"
    "   filter (where c.id is not null))[1] as pays"
    " from clients cl join boutiques b on b.id = cl.boutique_id"
    " left join commandes c on c.client_id = cl.id"
    " where b.organisation_id = %(org)s"
)


def _regrouper(lignes: list[dict[str, Any]], bloques: set[str]) -> list[dict[str, Any]]:
    clients: dict[str, dict[str, Any]] = {}
    for li in lignes:
        c = clients.setdefault(
            li["cle"],
            {
                "cle": li["cle"],
                "telephone": li["telephone"],
                "nom": None,
                "boutiques": [],
                "commandes": 0,
                "livrees": 0,
                "refusees": 0,
                "pas_commande": 0,
                "encaisse": 0,
                "derniere": None,
                "derniere_id": None,
                "derniere_numero": None,
                "pays": None,
            },
        )
        c["nom"] = c["nom"] or li["nom"]
        if li["boutique"] not in c["boutiques"]:
            c["boutiques"].append(li["boutique"])
        for champ in ("commandes", "livrees", "refusees", "pas_commande", "encaisse"):
            c[champ] += li[champ]
        if li["derniere"] is not None and (c["derniere"] is None or li["derniere"] > c["derniere"]):
            c["derniere"] = li["derniere"]
            c["derniere_id"] = li["derniere_id"]
            c["derniere_numero"] = li["derniere_numero"]
            c["pays"] = li["pays"]
    for c in clients.values():
        h = Historique(c["commandes"], c["livrees"], c["refusees"], c["pas_commande"])
        c["en_liste_noire"] = c["telephone"] in bloques
        c["score"] = score_client(h)
        c["risque"] = risque_client(h)
        c["segments"] = segments(h, c["en_liste_noire"])
    return sorted(
        clients.values(),
        key=lambda c: (c["derniere"] is not None, c["derniere"] or 0),
        reverse=True,
    )


async def _bloques(cx: Connexion, membre: Membre) -> set[str]:
    curseur = await cx.execute(
        "select telephone from liste_noire where organisation_id = %s", (membre.organisation_id,)
    )
    return {r["telephone"] for r in await curseur.fetchall()}


@routeur.get("/clients")
async def liste_clients(
    membre: Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_VOIR))],
    cx: Bd,
    recherche: Annotated[str | None, Query(max_length=60)] = None,
    segment: Annotated[str | None, Query()] = None,
    pays: Annotated[str | None, Query(pattern="^[A-Z]{2}$")] = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 200,
) -> list[dict[str, Any]]:
    if segment is not None and segment not in SEGMENTS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Segment inconnu")
    filtre = ""
    params: dict[str, Any] = {"org": membre.organisation_id, "pas_commande": MOTIF_PAS_COMMANDE}
    if recherche and recherche.strip():
        filtre = " and (cl.nom ilike %(motif)s or cl.telephone like %(chiffres)s)"
        texte = recherche.strip()
        params["motif"] = f"%{texte}%"
        chiffres = re.sub(r"\D", "", texte)
        params["chiffres"] = f"%{chiffres}%" if chiffres else "-"
    curseur = await cx.execute(
        COMPTEURS + filtre + " group by cl.id, b.nom",  # noqa: S608 (texte fixe)
        params,
    )
    clients = _regrouper(await curseur.fetchall(), await _bloques(cx, membre))
    if segment is not None:
        clients = [c for c in clients if segment in c["segments"]]
    if pays is not None:
        clients = [c for c in clients if c["pays"] == pays]
    return clients[:limite]


@routeur.get("/clients/{cle}")
async def fiche_client(
    cle: str,
    membre: Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_VOIR))],
    cx: Bd,
) -> dict[str, Any]:
    """Toutes les commandes du numéro, tous statuts, toutes boutiques ; et ses signalements."""
    if E164.match(cle):
        condition, valeur = "cl.telephone = %(cle)s", cle
    else:
        try:
            valeur = str(UUID(cle))
        except ValueError:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Client introuvable") from None
        condition = "cl.id = %(cle)s::uuid and cl.telephone is null"
    params = {"org": membre.organisation_id, "cle": valeur, "pas_commande": MOTIF_PAS_COMMANDE}
    curseur = await cx.execute(
        COMPTEURS + f" and {condition} group by cl.id, b.nom",  # noqa: S608 (texte fixe)
        params,
    )
    lignes = await curseur.fetchall()
    if not lignes:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Client introuvable")
    client = _regrouper(lignes, await _bloques(cx, membre))[0]
    commandes = await cx.execute(
        "select c.id, c.numero, c.statut::text as statut, c.motif, c.montant, c.unites,"  # noqa: S608 (texte fixe)
        " c.en_test, c.recue_le, c.livree_le, b.nom as boutique, p.nom as produit"
        " from commandes c join clients cl on cl.id = c.client_id"
        " join boutiques b on b.id = c.boutique_id join produits p on p.id = c.produit_id"
        f" where b.organisation_id = %(org)s and {condition}"
        " order by c.recue_le desc",
        params,
    )
    client["historique"] = await commandes.fetchall()
    signalements = await cx.execute(
        "select s.motif, s.signale_le, coalesce(u.nom, u.email) as par"
        " from liste_noire l join signalements_liste_noire s on s.liste_noire_id = l.id"
        " join utilisateurs u on u.id = s.utilisateur_id"
        " where l.organisation_id = %s and l.telephone = %s order by s.signale_le desc",
        (membre.organisation_id, client["telephone"]),
    )
    client["signalements"] = await signalements.fetchall()
    return client


class Signalement(BaseModel):
    telephone: str = Field(pattern=E164.pattern)
    motif: str | None = Field(default=None, max_length=300)


@routeur.post("/liste-noire", status_code=status.HTTP_201_CREATED)
async def bloquer(
    corps: Signalement,
    membre: Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_GERER))],
    cx: Bd,
) -> dict[str, str]:
    """Met le numéro en liste noire (ou ajoute ton signalement s'il y est déjà)."""
    motif = corps.motif.strip() if corps.motif and corps.motif.strip() else None
    ligne = await (
        await cx.execute(
            "insert into liste_noire (organisation_id, telephone) values (%s, %s)"
            " on conflict (organisation_id, telephone) do nothing returning id",
            (membre.organisation_id, corps.telephone),
        )
    ).fetchone()
    nouveau = ligne is not None
    if ligne is None:
        ligne = await (
            await cx.execute(
                "select id from liste_noire where organisation_id = %s and telephone = %s",
                (membre.organisation_id, corps.telephone),
            )
        ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Liste noire indisponible")
    await cx.execute(
        "insert into signalements_liste_noire (liste_noire_id, utilisateur_id, motif)"
        " values (%s, %s, %s) on conflict (liste_noire_id, utilisateur_id)"
        " do update set motif = excluded.motif, signale_le = now()",
        (ligne["id"], membre.utilisateur_id, motif),
    )
    await journaliser(
        cx,
        membre,
        "bloquer_client" if nouveau else "signaler_client",
        "liste_noire",
        ligne["id"],
        apres={"telephone": masquer(corps.telephone), "motif": motif},
    )
    return {"id": str(ligne["id"])}


@routeur.delete("/liste-noire/{telephone}")
async def debloquer(
    telephone: str,
    membre: Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_GERER))],
    cx: Bd,
) -> dict[str, bool]:
    """Retire le numéro de la liste noire pour toute l'organisation (noté au journal)."""
    ligne = await (
        await cx.execute(
            "delete from liste_noire where organisation_id = %s and telephone = %s returning id",
            (membre.organisation_id, telephone),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ce numéro n’est pas en liste noire")
    await journaliser(
        cx,
        membre,
        "debloquer_client",
        "liste_noire",
        ligne["id"],
        avant={"telephone": masquer(telephone)},
    )
    return {"retire": True}
