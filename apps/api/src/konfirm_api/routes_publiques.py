"""Seules routes sans jeton de connexion. Toute autre route exige utilisateur_courant
(un test le vérifie). Les webhooks entrants viendront ici, protégés par leur signature."""

from fastapi import APIRouter

from konfirm_api.version import VERSION

routeur = APIRouter()

ROUTES_PUBLIQUES = {"/sante"}


@routeur.get("/sante")
async def sante() -> dict[str, str]:
    return {"statut": "ok", "version": VERSION}
