"""J08 : WhatsApp par QR code (WAHA). Le navigateur ne parle jamais à WAHA : tout passe ici.

- GET /whatsapp/numeros : les numéros, leur état, et les boutiques sans numéro connecté.
- POST /whatsapp/numeros : enregistre un numéro d'une boutique et crée sa session WAHA.
- GET /whatsapp/numeros/{id}/connexion : où en est la connexion (QR à scanner, connecté, échec,
  passkey) ; le navigateur la relit toutes les quelques secondes pendant le scan.
- POST …/reconnecter, …/deconnecter ; PATCH /whatsapp/numeros/{id} (nom, limites, pause).
- POST /webhooks/waha (publique, appelée par WAHA dans le même Docker) : signature HMAC vérifiée
  sur le corps brut, puis mise en file ; le worker dédoublonne et range le message.

Jamais de téléphone complet, de clé ni de QR dans les journaux.
"""

import json
import logging
from collections.abc import AsyncIterator
from typing import Annotated, Any
from uuid import UUID

import httpx
import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from konfirm_db.droits import Droit
from konfirm_integrations.telephone import masquer, normaliser
from konfirm_integrations.whatsapp import Refus, lire_evenement, verifier_signature
from konfirm_integrations.whatsapp.waha import EchecWaha, Waha
from pydantic import BaseModel, Field, model_validator

from konfirm_api.config import lire_config
from konfirm_api.file import RECEVOIR_WHATSAPP
from konfirm_api.routes.shopify import Deposer, deposer
from konfirm_api.securite import Connexion, Membre, bd, exige_droit, journaliser

journal = logging.getLogger("konfirm.whatsapp")

routeur = APIRouter(prefix="/whatsapp")
routeur_public = APIRouter()

CHEMIN_WEBHOOK = "/webhooks/waha"

WAHA_MUET = HTTPException(
    status.HTTP_503_SERVICE_UNAVAILABLE, "WhatsApp (WAHA) ne répond pas : réessaie dans un instant"
)


# --- Dépendances (remplacées dans les tests) ------------------------------------------------


async def client_waha() -> AsyncIterator[Waha]:
    config = lire_config()
    if config.waha_api_key is None or config.waha_hmac_key is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "WAHA_API_KEY et WAHA_HMAC_KEY ne sont pas réglées"
        )
    async with httpx.AsyncClient() as http:
        yield Waha(
            http,
            config.waha_url,
            config.waha_api_key.get_secret_value(),
            config.waha_hmac_key.get_secret_value(),
        )


def cle_hmac_waha() -> str:
    cle = lire_config().waha_hmac_key
    if cle is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "WAHA_HMAC_KEY n'est pas réglée")
    return cle.get_secret_value()


WahaD = Annotated[Waha, Depends(client_waha)]
BdD = Annotated[Connexion, Depends(bd)]
Voir = Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_VOIR))]
Gerer = Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_MODIFIER))]


def adresse_webhook() -> str:
    return f"{lire_config().url_interne_api}{CHEMIN_WEBHOOK}"


async def _numero(cx: Connexion, membre: Membre, numero_id: UUID) -> dict[str, Any]:
    ligne = await (
        await cx.execute(
            "select n.id, n.boutique_id, n.libelle, n.numero, n.statut, n.session_waha"
            " from numeros_whatsapp n join boutiques b on b.id = n.boutique_id"
            " where n.id = %s and b.organisation_id = %s",
            (numero_id, membre.organisation_id),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Numéro introuvable")
    return ligne


async def _creer_session(waha: Waha, membre: Membre, n: dict[str, Any]) -> None:
    await waha.creer_session(
        n["session_waha"],
        {
            "organisation_id": str(membre.organisation_id),
            "boutique_id": str(n["boutique_id"]),
            "numero_id": str(n["id"]),
        },
        adresse_webhook(),
    )


# --- Lecture ----------------------------------------------------------------------------------


@routeur.get("/numeros")
async def numeros(membre: Voir, cx: BdD) -> dict[str, Any]:
    liste = await (
        await cx.execute(
            "select n.id, n.boutique_id, b.nom as boutique, n.libelle, n.numero, n.mode::text,"
            " n.statut, n.plafond_jour, n.delai_min_s, n.delai_max_s, n.sante, n.connecte_le,"
            " (select count(*) from messages m join conversations c on c.id = m.conversation_id"
            "   where c.numero_id = n.id and m.auteur <> 'client'"
            "   and m.cree_le >= date_trunc('day', now())) as envoyes_aujourdhui"
            " from numeros_whatsapp n join boutiques b on b.id = n.boutique_id"
            " where b.organisation_id = %s order by b.nom, n.libelle",
            (membre.organisation_id,),
        )
    ).fetchall()
    boutiques = await (
        await cx.execute(
            "select b.id, b.nom, count(n.id) filter (where n.statut = 'connecte') as connectes"
            " from boutiques b left join numeros_whatsapp n on n.boutique_id = b.id"
            " where b.organisation_id = %s group by b.id, b.nom order by b.nom",
            (membre.organisation_id,),
        )
    ).fetchall()
    return {"numeros": liste, "boutiques": boutiques}


# --- Connexion d'un numéro --------------------------------------------------------------------


class NouveauNumero(BaseModel):
    boutique_id: UUID
    libelle: str = Field(min_length=1, max_length=80)
    numero: str = Field(min_length=6, max_length=30)


@routeur.post("/numeros", status_code=status.HTTP_201_CREATED)
async def ajouter(corps: NouveauNumero, membre: Gerer, cx: BdD, waha: WahaD) -> dict[str, Any]:
    boutique = await (
        await cx.execute(
            "select b.id, coalesce(array_agg(m.code) filter (where m.code is not null), '{}')"
            " as pays from boutiques b left join boutique_marches bm on bm.boutique_id = b.id"
            " left join marches m on m.id = bm.marche_id"
            " where b.id = %s and b.organisation_id = %s group by b.id",
            (corps.boutique_id, membre.organisation_id),
        )
    ).fetchone()
    if boutique is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Boutique introuvable")
    telephone = normaliser(corps.numero, boutique["pays"])
    if telephone is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Numéro invalide : écris-le avec l’indicatif du pays (ex. +225 07 00 00 00 00)",
        )
    try:
        async with cx.transaction():
            n = await (
                await cx.execute(
                    "insert into numeros_whatsapp (boutique_id, libelle, numero)"
                    " values (%s, %s, %s) returning id, boutique_id, session_waha",
                    (corps.boutique_id, corps.libelle.strip(), telephone),
                )
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Ce numéro est déjà relié à cette boutique"
        ) from None
    if n is None:  # impossible : insert … returning renvoie toujours une ligne
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Numéro non enregistré")
    try:
        await _creer_session(waha, membre, n)
    except EchecWaha as e:
        journal.error("session WAHA non créée : %s", e)
        raise WAHA_MUET from None  # la transaction de la requête est annulée : rien n'est gardé
    await journaliser(
        cx,
        membre,
        "connecter_whatsapp",
        "numero_whatsapp",
        n["id"],
        apres={"libelle": corps.libelle},
    )
    journal.info("numéro %s ajouté, session en attente du scan", masquer(telephone))
    return {"id": str(n["id"])}


@routeur.get("/numeros/{numero_id}/connexion")
async def connexion(numero_id: UUID, membre: Gerer, cx: BdD, waha: WahaD) -> dict[str, Any]:
    """Relue pendant le scan : à chaque SCAN_QR_CODE, un QR neuf (60 s, puis 20 s, 6 au plus)."""
    n = await _numero(cx, membre, numero_id)
    try:
        etat = await waha.statut(n["session_waha"])
        if etat is None:
            return {"etat": "absente"}
        match etat.statut:
            case "SCAN_QR_CODE":
                return {"etat": "qr", "qr": await waha.qr(n["session_waha"])}
            case "WORKING":
                if etat.telephone is not None and etat.telephone != n["numero"]:
                    # Pas le numéro annoncé (peut-être le principal) : on coupe tout de suite.
                    await waha.deconnecter(n["session_waha"])
                    await cx.execute(
                        "update numeros_whatsapp set statut = 'deconnecte' where id = %s",
                        (n["id"],),
                    )
                    await journaliser(
                        cx, membre, "whatsapp_mauvais_numero", "numero_whatsapp", n["id"]
                    )
                    return {"etat": "mauvais_numero", "numero_scanne": etat.telephone}
                if n["statut"] in ("en_attente", "deconnecte"):
                    await cx.execute(
                        "update numeros_whatsapp set statut = 'connecte' where id = %s", (n["id"],)
                    )
                return {"etat": "pause" if n["statut"] == "pause" else "connecte"}
            case "PASSKEY_REQUIRED" | "PASSKEY_CONFIRMATION_REQUIRED":
                return {"etat": "passkey"}
            case "FAILED":
                return {"etat": "echec"}
            case "STOPPED":
                return {"etat": "arrete"}
            case _:
                return {"etat": "demarrage"}
    except EchecWaha as e:
        journal.warning("état de connexion illisible : %s", e)
        raise WAHA_MUET from None


@routeur.post("/numeros/{numero_id}/reconnecter")
async def reconnecter(numero_id: UUID, membre: Gerer, cx: BdD, waha: WahaD) -> dict[str, str]:
    """« Recommencer » : nouvelle série de QR codes (après un échec ou une déconnexion)."""
    n = await _numero(cx, membre, numero_id)
    try:
        if not await waha.relancer(n["session_waha"]):
            await _creer_session(waha, membre, n)
    except EchecWaha as e:
        journal.error("reconnexion impossible : %s", e)
        raise WAHA_MUET from None
    await cx.execute("update numeros_whatsapp set statut = 'en_attente' where id = %s", (n["id"],))
    await journaliser(cx, membre, "reconnecter_whatsapp", "numero_whatsapp", n["id"])
    return {"etat": "en_attente"}


@routeur.post("/numeros/{numero_id}/deconnecter")
async def deconnecter(numero_id: UUID, membre: Gerer, cx: BdD, waha: WahaD) -> dict[str, str]:
    n = await _numero(cx, membre, numero_id)
    try:
        await waha.deconnecter(n["session_waha"])
    except EchecWaha as e:
        journal.error("déconnexion impossible : %s", e)
        raise WAHA_MUET from None
    await cx.execute("update numeros_whatsapp set statut = 'deconnecte' where id = %s", (n["id"],))
    await journaliser(cx, membre, "deconnecter_whatsapp", "numero_whatsapp", n["id"])
    return {"etat": "deconnecte"}


class Reglages(BaseModel):
    libelle: str | None = Field(default=None, min_length=1, max_length=80)
    plafond_jour: int | None = Field(default=None, ge=1, le=1000)
    delai_min_s: int | None = Field(default=None, ge=5, le=3600)
    delai_max_s: int | None = Field(default=None, ge=5, le=3600)
    pause: bool | None = None

    @model_validator(mode="after")
    def _delais(self) -> "Reglages":
        if (
            self.delai_min_s is not None
            and self.delai_max_s is not None
            and self.delai_max_s < self.delai_min_s
        ):
            raise ValueError("le délai maximum doit être au moins égal au minimum")
        return self


@routeur.patch("/numeros/{numero_id}")
async def regler(
    numero_id: UUID, corps: Reglages, membre: Gerer, cx: BdD, waha: WahaD
) -> dict[str, Any]:
    n = await _numero(cx, membre, numero_id)
    champs = corps.model_dump(exclude_none=True, exclude={"pause"})
    if corps.pause is True:
        if n["statut"] != "connecte":
            raise HTTPException(status.HTTP_409_CONFLICT, "Seul un numéro connecté se met en pause")
        champs["statut"] = "pause"
    elif corps.pause is False and n["statut"] == "pause":
        try:
            etat = await waha.statut(n["session_waha"])
        except EchecWaha:
            raise WAHA_MUET from None
        if etat is None or etat.statut != "WORKING":
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Ce numéro n’est plus connecté : reconnecte-le d’abord"
            )
        champs["statut"] = "connecte"
    if not champs:
        return {"id": str(n["id"])}
    colonnes = ", ".join(f"{c} = %({c})s" for c in champs)
    try:
        await cx.execute(
            f"update numeros_whatsapp set {colonnes} where id = %(id)s",  # noqa: S608 (colonnes fixes)
            {**champs, "id": n["id"]},
        )
    except psycopg.errors.CheckViolation:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Le délai maximum doit être au moins égal au minimum",
        ) from None
    await journaliser(cx, membre, "regler_whatsapp", "numero_whatsapp", n["id"], apres=champs)
    return {"id": str(n["id"])}


# --- Webhook WAHA -----------------------------------------------------------------------------


@routeur_public.post(CHEMIN_WEBHOOK)
async def webhook(
    request: Request,
    cle: Annotated[str, Depends(cle_hmac_waha)],
    mettre_en_file: Annotated[Deposer, Depends(deposer)],
) -> Response:
    corps = await request.body()
    try:
        verifier_signature(corps, request.headers.get("x-webhook-hmac"), cle)
        donnees = json.loads(corps)
        if not isinstance(donnees, dict):
            raise Refus("corps illisible")
        evenement = lire_evenement(donnees)
    except (Refus, ValueError):
        journal.warning("webhook WAHA refusé : signature fausse ou corps illisible")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Signature refusée") from None
    if evenement.contenu is None:
        return Response(status_code=status.HTTP_200_OK)  # événement sans intérêt : ignoré
    # Le worker dédoublonne par l'id du message ; si la file est en panne, WAHA renverra.
    await mettre_en_file(RECEVOIR_WHATSAPP, {"evenement": donnees})
    return Response(status_code=status.HTTP_200_OK)
