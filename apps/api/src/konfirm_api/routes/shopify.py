"""J05 : connexion d'une boutique Shopify et réception de ses webhooks.

- POST /shopify/connexion (protégée par le JWT) : renvoie l'adresse d'autorisation Shopify,
  avec un state signé par l'API (organisation, utilisateur, boutique, nombre aléatoire, 10 min).
- GET /shopify/retour (publique, appelée par Shopify) : vérifie dans l'ordre la signature HMAC,
  le state, puis le domaine ; 401 sans rien enregistrer si l'un échoue. Échange le code contre
  un jeton hors ligne qui expire, enregistre les jetons chiffrés, crée les webhooks.
- POST /webhooks/shopify (publique) : vérifie la signature, dédoublonne, met en file, répond
  tout de suite (Shopify renvoie au bout de 5 s).

Jamais de jeton, de secret ni de téléphone dans les journaux ou les réponses.
"""

import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated, Any
from urllib.parse import urlencode
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from konfirm_db.droits import Droit
from konfirm_integrations.chiffrement import CleInvalide, Coffre
from konfirm_integrations.shopify import admin, oauth
from konfirm_integrations.shopify.historique import AUTORISATION_TOUT
from konfirm_integrations.shopify.imports import ImportDejaEnCours, planifier
from konfirm_integrations.shopify.jetons import enregistrer_jetons
from konfirm_integrations.shopify.securite import (
    Refus,
    domaine_valide,
    lire_state,
    normaliser_domaine,
    signer_state,
    verifier_hmac_requete,
    verifier_hmac_webhook,
)
from psycopg_pool import AsyncConnectionPool
from pydantic import BaseModel, Field

from konfirm_api.config import lire_config
from konfirm_api.file import FILE_DE, FILE_FOND, IMPORTER_HISTORIQUE, INGERER_COMMANDE
from konfirm_api.securite import Connexion, Membre, bd, exige_droit, pool_bd

journal = logging.getLogger("konfirm.shopify")

routeur = APIRouter()  # protégé (inclus sous le routeur qui exige le JWT)
routeur_public = APIRouter()  # chemins listés dans routes_publiques.ROUTES_PUBLIQUES

CHEMIN_RETOUR = "/shopify/retour"
CHEMIN_WEBHOOKS = "/webhooks/shopify"

SUJETS_COMMANDES = {"orders/create", "orders/updated", "orders/cancelled"}
SUJETS_CONFIDENTIALITE = {"customers/data_request", "customers/redact", "shop/redact"}

REFUSE = HTTPException(status.HTTP_401_UNAUTHORIZED, "Signature refusée")


# --- Dépendances (remplacées dans les tests) ------------------------------------------------


def appli_shopify() -> oauth.Appli:
    config = lire_config()
    if config.shopify_client_id is None or config.shopify_client_secret is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "SHOPIFY_CLIENT_ID et SHOPIFY_CLIENT_SECRET ne sont pas réglés",
        )
    return oauth.Appli(
        config.shopify_client_id,
        config.shopify_client_secret.get_secret_value(),
        config.autorisations_shopify(),
    )


def coffre() -> Coffre:
    cle = lire_config().cle_chiffrement_jetons
    if cle is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "CLE_CHIFFREMENT_JETONS n'est pas réglée"
        )
    try:
        return Coffre(cle.get_secret_value())
    except CleInvalide as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None


async def client_http() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as http:
        yield http


Deposer = Callable[[str, dict[str, Any]], Awaitable[None]]


def deposer(request: Request) -> Deposer:
    """Met une tâche dans la file Procrastinate ouverte au démarrage de l'API."""
    file = getattr(request.app.state, "file", None)
    if file is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "File de tâches non configurée")

    async def mettre(tache: str, arguments: dict[str, Any]) -> None:
        await file.configure_task(tache, queue=FILE_DE.get(tache, FILE_FOND)).defer_async(
            **arguments
        )

    return mettre


AppliD = Annotated[oauth.Appli, Depends(appli_shopify)]
CoffreD = Annotated[Coffre, Depends(coffre)]
HttpD = Annotated[httpx.AsyncClient, Depends(client_http)]
PoolD = Annotated[AsyncConnectionPool[Connexion], Depends(pool_bd)]


# --- Connexion --------------------------------------------------------------------------------


class DemandeConnexion(BaseModel):
    domaine: str = Field(min_length=3, max_length=255)


@routeur.post("/shopify/connexion")
async def connexion(
    corps: DemandeConnexion,
    membre: Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_MODIFIER))],
    appli: AppliD,
    le_coffre: CoffreD,
) -> dict[str, str]:
    try:
        domaine = normaliser_domaine(corps.domaine)
    except Refus:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "L’adresse doit finir par .myshopify.com (ex. ma-boutique.myshopify.com)",
        ) from None
    state = signer_state(le_coffre, membre.organisation_id, membre.utilisateur_id, domaine)
    retour = lire_config().adresse_publique(CHEMIN_RETOUR)
    return {"adresse": oauth.adresse_autorisation(appli, domaine, retour, state)}


def vers_boutiques(resultat: str) -> RedirectResponse:
    """Retour vers la page Boutiques, avec le résultat à afficher (jamais de donnée sensible)."""
    adresse = f"{lire_config().url_web}/boutiques?{urlencode({'shopify': resultat})}"
    return RedirectResponse(adresse, status_code=status.HTTP_303_SEE_OTHER)


def initiales(nom: str) -> str:
    mots = [m for m in nom.replace("-", " ").split() if m]
    return ("".join(m[0] for m in mots[:2]) or nom[:2]).upper()[:4]


@routeur_public.get(CHEMIN_RETOUR)
async def retour(
    request: Request,
    appli: AppliD,
    le_coffre: CoffreD,
    http: HttpD,
    pool: PoolD,
    mettre_en_file: Annotated[Deposer, Depends(deposer)],
) -> Response:
    parametres = dict(request.query_params)
    # 1. Signature HMAC de Shopify ; 2. state ; 3. domaine. Rien n'est enregistré avant.
    try:
        verifier_hmac_requete(parametres, appli.client_secret)
        state = lire_state(le_coffre, parametres.get("state"))
        domaine = parametres.get("shop", "")
        if not domaine_valide(domaine) or domaine.lower() != state.domaine:
            raise Refus("domaine")
    except Refus as e:
        journal.warning("retour Shopify refusé : %s", e)
        raise REFUSE from None
    domaine = domaine.lower()
    code = parametres.get("code")
    if not code:
        raise REFUSE

    async with pool.connection() as cx:
        droit = await (
            await cx.execute(
                "select 1 from membres m join technique.droits_roles d on d.role = m.role"
                " where m.organisation_id = %s and m.utilisateur_id = %s and m.actif"
                " and d.droit = %s",
                (state.organisation_id, state.utilisateur_id, Droit.CONFIGURATION_MODIFIER.value),
            )
        ).fetchone()
    if droit is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ton rôle ne permet pas cette action")

    try:
        jetons = await oauth.echanger_code(http, appli, domaine, code)
    except oauth.EchecShopify as e:
        journal.warning("échange du code refusé pour %s : %s", domaine, e)
        return vers_boutiques("erreur")
    if oauth.autorisations_manquantes(appli, jetons.autorisations):
        # Connexion refusée : rien n'est enregistré, la page explique quoi accepter.
        return vers_boutiques("autorisations")
    try:
        nom = await admin.nom_boutique(http, domaine, jetons.acces)
    except oauth.EchecShopify:
        nom = domaine.removesuffix(".myshopify.com")

    async with pool.connection() as cx, cx.transaction():
        ligne = await (
            await cx.execute(
                "insert into boutiques (organisation_id, nom, initiales, domaine_shopify, etat,"
                " connectee_le, deconnectee_le) values (%s, %s, %s, %s, 'connectee', now(), null)"
                " on conflict (domaine_shopify) do update set etat = 'connectee',"
                "  connectee_le = now(), deconnectee_le = null"
                " where boutiques.organisation_id = excluded.organisation_id"
                " returning id",
                (state.organisation_id, nom, initiales(nom), domaine),
            )
        ).fetchone()
        if ligne is None:
            journal.warning("boutique %s déjà reliée à une autre organisation", domaine)
            return vers_boutiques("deja_reliee")
        boutique_id: UUID = ligne["id"]
        await enregistrer_jetons(cx, le_coffre, boutique_id, jetons)
        await cx.execute(
            "insert into journal_audit (organisation_id, utilisateur_id, action, objet_type,"
            " objet_id, apres) values (%s, %s, 'connecter_shopify', 'boutique', %s, %s)",
            (
                state.organisation_id,
                state.utilisateur_id,
                boutique_id,
                json.dumps({"domaine_shopify": domaine, "autorisations": jetons.autorisations}),
            ),
        )

    # Historique : toute la période autorisée à la première connexion ; après l'ajout de
    # read_all_orders, seulement les mois manquants. Mis en file après l'enregistrement.
    try:
        async with pool.connection() as cx, cx.transaction():
            import_id = await planifier(cx, boutique_id)
    except ImportDejaEnCours:
        import_id = None
    if import_id is not None:
        await mettre_en_file(IMPORTER_HISTORIQUE, {"import_id": str(import_id)})

    try:
        bilan = await admin.installer_webhooks(
            http, domaine, jetons.acces, lire_config().adresse_publique(CHEMIN_WEBHOOKS)
        )
    except oauth.EchecShopify as e:
        journal.error("webhooks non créés pour %s : %s", domaine, e)
        return vers_boutiques("webhooks")
    journal.info(
        "boutique %s connectée ; webhooks créés %s, déplacés %s, déjà là %s",
        domaine,
        bilan.crees,
        bilan.deplaces,
        bilan.deja_la,
    )
    return vers_boutiques("connectee")


# --- Webhooks ---------------------------------------------------------------------------------


@routeur_public.post(CHEMIN_WEBHOOKS)
async def webhook(
    request: Request,
    appli: AppliD,
    pool: PoolD,
    mettre_en_file: Annotated[Deposer, Depends(deposer)],
) -> Response:
    corps = await request.body()
    try:
        verifier_hmac_webhook(
            corps, request.headers.get("x-shopify-hmac-sha256"), appli.client_secret
        )
    except Refus:
        journal.warning("webhook refusé : signature fausse")
        raise REFUSE from None
    domaine = (request.headers.get("x-shopify-shop-domain") or "").lower()
    sujet = request.headers.get("x-shopify-topic") or ""
    webhook_id = request.headers.get("x-shopify-webhook-id") or request.headers.get(
        "x-shopify-event-id"
    )
    if not webhook_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "En-tête X-Shopify-Webhook-Id manquant")

    async with pool.connection() as cx, cx.transaction():
        boutique = await (
            await cx.execute("select id from boutiques where domaine_shopify = %s", (domaine,))
        ).fetchone()
        if boutique is None:
            # Boutique inconnue (jamais connectée ou supprimée) : on répond 200 pour que Shopify
            # n'insiste pas, et on n'enregistre rien.
            journal.warning("webhook %s pour une boutique inconnue", sujet)
            return Response(status_code=status.HTTP_200_OK)
        boutique_id: UUID = boutique["id"]
        recu = await (
            await cx.execute(
                "insert into webhooks_recus (boutique_id, webhook_id, sujet) values (%s, %s, %s)"
                " on conflict (boutique_id, webhook_id)"
                " do update set doublons = webhooks_recus.doublons + 1"
                " returning id, (xmax = 0) as nouveau",
                (boutique_id, webhook_id, sujet),
            )
        ).fetchone()
        if recu is None:  # impossible : insert … returning renvoie toujours une ligne
            raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Webhook non enregistré")
        if not recu["nouveau"]:
            return Response(status_code=status.HTTP_200_OK)  # doublon : déjà reçu, ignoré

        if sujet in SUJETS_COMMANDES:
            try:
                commande = json.loads(corps)
            except ValueError:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Corps illisible") from None
            # Si la mise en file échoue, la transaction est annulée : Shopify renverra.
            await mettre_en_file(
                INGERER_COMMANDE,
                {
                    "webhook": recu["id"],
                    "boutique_id": str(boutique_id),
                    "sujet": sujet,
                    "commande": commande,
                },
            )
        elif sujet == "app/uninstalled":
            await cx.execute(
                "update boutiques set etat = 'deconnectee', deconnectee_le = now(),"
                " jeton_acces_chiffre = null, jeton_expire_le = null,"
                " jeton_rafraichissement_chiffre = null, rafraichissement_expire_le = null,"
                " autorisations = '{}' where id = %s",
                (boutique_id,),
            )
            await cx.execute(
                "update webhooks_recus set traite_le = now() where id = %s", (recu["id"],)
            )
        else:
            # Confidentialité (customers/data_request, customers/redact, shop/redact) : accepté
            # et journalisé ; le traitement complet vient en J19.
            if sujet not in SUJETS_CONFIDENTIALITE:
                journal.info("webhook %s non attendu : journalisé", sujet)
    return Response(status_code=status.HTTP_200_OK)


# --- Import de l'historique (J06) -------------------------------------------------------------


@routeur.get("/shopify/historique")
async def etat_historique(
    membre: Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_VOIR))],
    cx: Annotated[Connexion, Depends(bd)],
) -> list[dict[str, Any]]:
    """Dernier import de chaque boutique, pour la barre de progression de l'écran Boutiques."""
    curseur = await cx.execute(
        "select b.id as boutique_id, %s <> all(b.autorisations) as limite_60_jours,"
        " i.id, i.du, i.au, i.etat::text as etat, i.lignes, i.total, i.erreur, i.maj_le"
        " from boutiques b left join lateral (select * from imports_shopify i"
        "   where i.boutique_id = b.id order by i.cree_le desc limit 1) i on true"
        " where b.organisation_id = %s",
        (AUTORISATION_TOUT, membre.organisation_id),
    )
    return await curseur.fetchall()


@routeur.post("/shopify/boutiques/{boutique_id}/historique", status_code=status.HTTP_202_ACCEPTED)
async def relancer_historique(
    boutique_id: UUID,
    membre: Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_MODIFIER))],
    cx: Annotated[Connexion, Depends(bd)],
    mettre_en_file: Annotated[Deposer, Depends(deposer)],
) -> dict[str, Any]:
    """« Relancer » : reprend un import en erreur, sinon réimporte toute la période."""
    boutique = await (
        await cx.execute(
            "select etat from boutiques where id = %s and organisation_id = %s",
            (boutique_id, membre.organisation_id),
        )
    ).fetchone()
    if boutique is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Boutique introuvable")
    if boutique["etat"] != "connectee":
        raise HTTPException(status.HTTP_409_CONFLICT, "Connecte d’abord la boutique à Shopify")
    try:
        async with cx.transaction():
            import_id = await planifier(cx, boutique_id, relance=True)
    except ImportDejaEnCours:
        raise HTTPException(status.HTTP_409_CONFLICT, "Un import est déjà en cours") from None
    if import_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Rien à importer pour cette boutique")
    # La transaction de la requête se valide juste après : si le worker passe avant, il ne voit
    # pas encore l'import et la tâche est rejouée quelques secondes plus tard.
    await mettre_en_file(IMPORTER_HISTORIQUE, {"import_id": str(import_id)})
    return {"id": str(import_id)}
