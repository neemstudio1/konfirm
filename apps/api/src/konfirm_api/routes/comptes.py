"""J03 : profil, organisations, équipe, invitations, journal d'audit."""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from uuid import UUID
from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from konfirm_db.droits import Droit, Role, a_droit
from pydantic import BaseModel, Field, field_validator

from konfirm_api.config import lire_config
from konfirm_api.emails import ErreurEmail, envoyer_email
from konfirm_api.erreurs import traduire_erreurs_bd
from konfirm_api.securite import (
    Connexion,
    Membre,
    Utilisateur,
    bd,
    exige_droit,
    journaliser,
    membre_courant,
    utilisateur_courant,
)

routeur = APIRouter()

DUREE_INVITATION = timedelta(days=7)
INATTENDU = HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Erreur inattendue")
NOMS_ROLES = {
    Role.PROPRIETAIRE: "propriétaire",
    Role.ADMINISTRATEUR: "administrateur",
    Role.MEDIA_BUYER: "media buyer",
    Role.LOGISTIQUE: "logistique",
    Role.CONFIRMATRICE: "confirmatrice",
    Role.LIVREUR: "livreur",
}


def hacher(jeton: str) -> str:
    return hashlib.sha256(jeton.encode()).hexdigest()


# --- Profil ----------------------------------------------------------------


@routeur.get("/moi")
async def moi(
    utilisateur: Annotated[Utilisateur, Depends(utilisateur_courant)],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, Any]:
    profil = await (
        await cx.execute(
            "select id, email, nom, photo_url, langue from utilisateurs where id = %s",
            (utilisateur.id,),
        )
    ).fetchone()
    organisations = await (
        await cx.execute(
            "select o.id, o.nom, m.role::text as role from membres m"
            " join organisations o on o.id = m.organisation_id"
            " where m.utilisateur_id = %s and m.actif order by m.cree_le",
            (utilisateur.id,),
        )
    ).fetchall()
    # Méthodes de connexion liées (e-mail, Google), lues dans le jeton.
    fournisseurs = utilisateur.claims.get("app_metadata", {}).get("providers", [])
    return {"profil": profil, "organisations": organisations, "fournisseurs": fournisseurs}


class ProfilModifie(BaseModel):
    nom: str | None = Field(default=None, max_length=120)
    langue: str | None = Field(default=None, pattern="^(fr|en)$")


@routeur.patch("/moi")
async def modifier_moi(
    corps: ProfilModifie,
    utilisateur: Annotated[Utilisateur, Depends(utilisateur_courant)],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, Any]:
    champs = corps.model_dump(exclude_unset=True)
    if champs:
        async with traduire_erreurs_bd():
            await cx.execute(
                "update utilisateurs set nom = coalesce(%s, nom), langue = coalesce(%s, langue)"
                " where id = %s",
                (champs.get("nom"), champs.get("langue"), utilisateur.id),
            )
    return {"ok": True}


# --- Organisations ---------------------------------------------------------


class NouvelleOrganisation(BaseModel):
    nom: str = Field(min_length=1, max_length=120)
    fuseau: str = "Africa/Abidjan"
    debut_semaine: int = Field(default=3, ge=0, le=6)  # 3 = mercredi

    @field_validator("fuseau")
    @classmethod
    def _fuseau_connu(cls, valeur: str) -> str:
        if valeur not in available_timezones():
            raise ValueError("fuseau horaire inconnu")
        return valeur


@routeur.get("/organisations")
async def mes_organisations(
    utilisateur: Annotated[Utilisateur, Depends(utilisateur_courant)],
    cx: Annotated[Connexion, Depends(bd)],
) -> list[dict[str, Any]]:
    return await (
        await cx.execute(
            "select o.id, o.nom, m.role::text as role from membres m"
            " join organisations o on o.id = m.organisation_id"
            " where m.utilisateur_id = %s and m.actif order by m.cree_le",
            (utilisateur.id,),
        )
    ).fetchall()


@routeur.post("/organisations", status_code=status.HTTP_201_CREATED)
async def creer_organisation(
    corps: NouvelleOrganisation,
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, UUID]:
    async with traduire_erreurs_bd():
        ligne = await (
            await cx.execute(
                "select technique.creer_organisation(%s, %s, %s::smallint) as id",
                (corps.nom.strip(), corps.fuseau, corps.debut_semaine),
            )
        ).fetchone()
    if ligne is None:
        raise INATTENDU
    return {"id": ligne["id"]}


@routeur.get("/organisations/courante")
async def organisation_courante(
    membre: Annotated[Membre, Depends(membre_courant)],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, Any]:
    org = await (
        await cx.execute(
            "select id, nom, forfait, fuseau, debut_semaine, devise_affichage, cree_le"
            " from organisations where id = %s",
            (membre.organisation_id,),
        )
    ).fetchone()
    # Droits du rôle : l'interface cache ce qui est interdit (l'API refuse de toute façon).
    droits = [d for d in Droit if a_droit(membre.role, d)]
    return {"organisation": org, "role": membre.role, "membre_id": membre.id, "droits": droits}


class OrganisationModifiee(BaseModel):
    nom: str | None = Field(default=None, min_length=1, max_length=120)
    fuseau: str | None = None
    debut_semaine: int | None = Field(default=None, ge=0, le=6)

    @field_validator("fuseau")
    @classmethod
    def _fuseau_connu(cls, valeur: str | None) -> str | None:
        if valeur is not None and valeur not in available_timezones():
            raise ValueError("fuseau horaire inconnu")
        return valeur


@routeur.patch("/organisations/courante")
async def modifier_organisation(
    corps: OrganisationModifiee,
    membre: Annotated[Membre, Depends(exige_droit(Droit.ORGANISATION_MODIFIER))],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, Any]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    avant = await (
        await cx.execute(
            "select nom, fuseau, debut_semaine from organisations where id = %s",
            (membre.organisation_id,),
        )
    ).fetchone()
    if champs:
        async with traduire_erreurs_bd():
            await cx.execute(
                "update organisations set nom = coalesce(%s, nom), fuseau = coalesce(%s, fuseau),"
                " debut_semaine = coalesce(%s::smallint, debut_semaine) where id = %s",
                (
                    champs.get("nom"),
                    champs.get("fuseau"),
                    champs.get("debut_semaine"),
                    membre.organisation_id,
                ),
            )
        await journaliser(
            cx, membre, "modifier", "organisation", membre.organisation_id, avant, champs
        )
    return {"ok": True}


# --- Équipe ----------------------------------------------------------------


@routeur.get("/equipe")
async def equipe(
    membre: Annotated[Membre, Depends(exige_droit(Droit.EQUIPE_VOIR))],
    cx: Annotated[Connexion, Depends(bd)],
) -> list[dict[str, Any]]:
    return await (
        await cx.execute(
            "select m.id, m.role::text as role, m.initiales, m.actif, m.cree_le,"
            " u.id as utilisateur_id, u.nom, u.email, u.photo_url"
            " from membres m join utilisateurs u on u.id = m.utilisateur_id"
            " where m.organisation_id = %s order by m.actif desc, m.cree_le",
            (membre.organisation_id,),
        )
    ).fetchall()


class MembreModifie(BaseModel):
    role: Role | None = None
    actif: bool | None = None


@routeur.patch("/equipe/{membre_id}")
async def modifier_membre(
    membre_id: UUID,
    corps: MembreModifie,
    membre: Annotated[Membre, Depends(exige_droit(Droit.EQUIPE_GERER))],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, Any]:
    if membre_id == membre.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Tu ne peux pas modifier ton propre accès")
    avant = await (
        await cx.execute(
            "select role::text as role, actif from membres where id = %s and organisation_id = %s",
            (membre_id, membre.organisation_id),
        )
    ).fetchone()
    if avant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Membre introuvable")
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    async with traduire_erreurs_bd():
        ligne = await (
            await cx.execute(
                "update membres set role = coalesce(%s::role_membre, role),"
                " actif = coalesce(%s, actif)"
                " where id = %s and organisation_id = %s returning id",
                (champs.get("role"), champs.get("actif"), membre_id, membre.organisation_id),
            )
        ).fetchone()
    if ligne is None:  # la RLS a refusé : rôle de propriétaire réservé au propriétaire
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ton rôle ne permet pas cette action")
    await journaliser(cx, membre, "modifier", "membre", membre_id, avant, champs)
    return {"ok": True}


# --- Invitations -------------------------------------------------------------


class NouvelleInvitation(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    role: Role


@routeur.get("/invitations")
async def invitations(
    membre: Annotated[Membre, Depends(exige_droit(Droit.EQUIPE_GERER))],
    cx: Annotated[Connexion, Depends(bd)],
) -> list[dict[str, Any]]:
    return await (
        await cx.execute(
            "select id, email, role::text as role, expire_le, acceptee_le, cree_le"
            " from invitations where organisation_id = %s and acceptee_le is null"
            " order by cree_le desc",
            (membre.organisation_id,),
        )
    ).fetchall()


async def envoyer_invitation(
    cx: Connexion, membre: Membre, email: str, role: Role, jeton: str
) -> None:
    org = await (
        await cx.execute("select nom from organisations where id = %s", (membre.organisation_id,))
    ).fetchone()
    lien = f"{lire_config().url_web}/invitation/{jeton}"
    variables = {
        "organisation": org["nom"] if org else "Konfirm",
        "role": NOMS_ROLES[role],
        "lien": lien,
    }
    try:
        await run_in_threadpool(envoyer_email, "invitation", email, variables)
    except ErreurEmail as e:
        # L'invitation est annulée avec la transaction : rien d'enregistré sans e-mail parti.
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, "L'e-mail d'invitation n'a pas pu partir"
        ) from e


@routeur.post("/invitations", status_code=status.HTTP_201_CREATED)
async def inviter(
    corps: NouvelleInvitation,
    membre: Annotated[Membre, Depends(exige_droit(Droit.EQUIPE_GERER))],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, UUID]:
    jeton = secrets.token_urlsafe(32)
    email = corps.email.lower()
    async with traduire_erreurs_bd(doublon="Une invitation attend déjà cette adresse"):
        ligne = await (
            await cx.execute(
                "insert into invitations (organisation_id, email, role, jeton_hash, expire_le,"
                " cree_par) values (%s, %s, %s, %s, %s, %s) returning id",
                (
                    membre.organisation_id,
                    email,
                    corps.role,
                    hacher(jeton),
                    datetime.now(UTC) + DUREE_INVITATION,
                    membre.utilisateur_id,
                ),
            )
        ).fetchone()
    if ligne is None:
        raise INATTENDU
    await journaliser(cx, membre, "inviter", "invitation", ligne["id"], None, {"role": corps.role})
    await envoyer_invitation(cx, membre, email, corps.role, jeton)
    return {"id": ligne["id"]}


@routeur.post("/invitations/{invitation_id}/renvoyer")
async def renvoyer_invitation(
    invitation_id: UUID,
    membre: Annotated[Membre, Depends(exige_droit(Droit.EQUIPE_GERER))],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, bool]:
    """Nouveau lien, valable 7 jours : l'ancien ne marche plus."""
    jeton = secrets.token_urlsafe(32)
    ligne = await (
        await cx.execute(
            "update invitations set jeton_hash = %s, expire_le = %s"
            " where id = %s and organisation_id = %s and acceptee_le is null"
            " returning email, role::text as role",
            (
                hacher(jeton),
                datetime.now(UTC) + DUREE_INVITATION,
                invitation_id,
                membre.organisation_id,
            ),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation introuvable")
    await journaliser(cx, membre, "renvoyer", "invitation", invitation_id)
    await envoyer_invitation(cx, membre, ligne["email"], Role(ligne["role"]), jeton)
    return {"ok": True}


@routeur.post("/invitations/{invitation_id}/annuler")
async def annuler_invitation(
    invitation_id: UUID,
    membre: Annotated[Membre, Depends(exige_droit(Droit.EQUIPE_GERER))],
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, bool]:
    """Pas de suppression : le lien expire tout de suite."""
    ligne = await (
        await cx.execute(
            "update invitations set expire_le = now()"
            " where id = %s and organisation_id = %s and acceptee_le is null returning id",
            (invitation_id, membre.organisation_id),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation introuvable")
    await journaliser(cx, membre, "annuler", "invitation", invitation_id)
    return {"ok": True}


class Acceptation(BaseModel):
    jeton: str = Field(min_length=20, max_length=200)


@routeur.post("/invitations/accepter")
async def accepter_invitation(
    corps: Acceptation,
    cx: Annotated[Connexion, Depends(bd)],
) -> dict[str, UUID]:
    """L'adresse du compte connecté (e-mail ou Google) doit être celle de l'invitation."""
    async with traduire_erreurs_bd():
        ligne = await (
            await cx.execute(
                "select technique.accepter_invitation(%s) as organisation_id",
                (hacher(corps.jeton),),
            )
        ).fetchone()
    if ligne is None:
        raise INATTENDU
    return {"organisation_id": ligne["organisation_id"]}


# --- Journal d'audit -----------------------------------------------------------


@routeur.get("/journal")
async def journal(
    membre: Annotated[Membre, Depends(exige_droit(Droit.AUDIT_VOIR))],
    cx: Annotated[Connexion, Depends(bd)],
) -> list[dict[str, Any]]:
    return await (
        await cx.execute(
            "select j.id, j.acteur, j.action, j.objet_type, j.objet_id, j.avant, j.apres,"
            " j.cree_le, u.nom, u.email"
            " from journal_audit j left join utilisateurs u on u.id = j.utilisateur_id"
            " where j.organisation_id = %s order by j.cree_le desc limit 200",
            (membre.organisation_id,),
        )
    ).fetchall()
