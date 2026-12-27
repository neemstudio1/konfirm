"""Seules routes sans jeton de connexion. Toute autre route exige utilisateur_courant
(un test le vérifie). Les routes appelées par Shopify et par WAHA sont protégées par leur
signature HMAC."""

from fastapi import APIRouter

from konfirm_api.routes import shopify, whatsapp
from konfirm_api.version import VERSION

routeur = APIRouter()

ROUTES_PUBLIQUES = {
    "/sante",
    shopify.CHEMIN_RETOUR,
    shopify.CHEMIN_WEBHOOKS,
    whatsapp.CHEMIN_WEBHOOK,
}


@routeur.get("/sante")
async def sante() -> dict[str, str]:
    return {"statut": "ok", "version": VERSION}


routeur.include_router(shopify.routeur_public)
routeur.include_router(whatsapp.routeur_public)
