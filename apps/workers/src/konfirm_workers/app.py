"""Worker : exécute les tâches de la file Procrastinate (schéma Postgres « taches »)."""

import asyncio
import contextlib
import sys
from datetime import UTC, datetime
from typing import Any

import httpx
import procrastinate
import psycopg
from konfirm_api import alertes
from konfirm_api.config import lire_config
from konfirm_api.file import (
    ENVOYER_WHATSAPP,
    IMPORTER_HISTORIQUE,
    INGERER_COMMANDE,
    RECEVOIR_WHATSAPP,
    REPONDRE_HUMAIN,
    creer_file,
)
from konfirm_api.surveillance import demarrer_sentry
from konfirm_integrations.chiffrement import Coffre
from konfirm_integrations.shopify.oauth import Appli
from konfirm_integrations.whatsapp.waha import Waha
from psycopg.rows import dict_row

from konfirm_workers import envoi, historique, ingestion, suivi, whatsapp
from konfirm_workers.lancer import CONCURRENCE

config = lire_config()
if config.database_url is None:
    sys.exit("DATABASE_URL manque dans le fichier .env : le worker ne peut pas démarrer.")
demarrer_sentry("worker", config)
URL_BD = config.database_url.get_secret_value()

app = creer_file(URL_BD, max_connexions=CONCURRENCE + 4)  # tâches, plus écoute et suivi


@app.task(name="verification")
async def verification() -> str:
    """Tâche sans effet, pour vérifier que la file tourne."""
    return "ok"


# Shopify renvoie lui-même un webhook non reçu ; ici, on réessaie une erreur passagère
# (base ou réseau) 5 fois, de plus en plus espacées.
@app.task(
    name=INGERER_COMMANDE,
    retry=procrastinate.RetryStrategy(max_attempts=5, exponential_wait=5),
)
async def ingerer_commande(
    webhook: int, boutique_id: str, sujet: str, commande: dict[str, Any]
) -> str:
    return await ingestion.ingerer_depuis_file(URL_BD, webhook, boutique_id, sujet, commande)


def _appli_et_coffre() -> tuple[Appli, Coffre]:
    """Lus au moment de la tâche : sans clés Shopify, seul l'import échoue, pas le worker."""
    if (
        config.shopify_client_id is None
        or config.shopify_client_secret is None
        or config.cle_chiffrement_jetons is None
    ):
        raise RuntimeError(
            "SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET ou CLE_CHIFFREMENT_JETONS manque dans .env"
        )
    appli = Appli(
        config.shopify_client_id,
        config.shopify_client_secret.get_secret_value(),
        config.autorisations_shopify(),
    )
    return appli, Coffre(config.cle_chiffrement_jetons.get_secret_value())


# Message WhatsApp reçu ou changement d'état d'un numéro. Erreur passagère : 5 essais. Expéditeur
# caché (@lid) encore inconnu de WAHA : le message attend, nouvel essai à 5, 10, 20… min (6 fois).
ESSAIS_LID = 6


@app.task(
    name=RECEVOIR_WHATSAPP,
    retry=procrastinate.RetryStrategy(max_attempts=5, exponential_wait=5),
)
async def recevoir_whatsapp(
    evenement: dict[str, Any], tentative: int = 0, fichier: str | None = None
) -> str:
    bilan = await whatsapp.recevoir_depuis_file(URL_BD, config, evenement, tentative, fichier)
    if bilan.resultat == "en_attente" and tentative < ESSAIS_LID:
        await recevoir_whatsapp.configure(schedule_in={"seconds": 300 * 2**tentative}).defer_async(
            evenement=evenement, tentative=tentative + 1, fichier=bilan.fichier
        )
    return bilan.resultat


# Une coupure (worker relancé, base injoignable) : la tâche est rejouée et repart du curseur.
@app.task(
    name=IMPORTER_HISTORIQUE,
    retry=procrastinate.RetryStrategy(max_attempts=5, exponential_wait=10),
)
async def importer_historique(import_id: str) -> str:
    appli, coffre = _appli_et_coffre()
    return await historique.importer_depuis_file(URL_BD, appli, coffre, import_id)


# --- Envoi WhatsApp protégé (J09) ---------------------------------------------------------------
# Une tâche par numéro, jamais deux en même temps (règle 18 : une conversation à la fois). Elle
# envoie le message dû, puis se reprogramme à l'heure du suivant. Toutes les minutes, un contrôle
# relance les numéros qui ont un message dû ; toutes les 15 min, la surveillance (règles 46-55).


async def _connexion() -> psycopg.AsyncConnection[Any]:
    return await psycopg.AsyncConnection.connect(URL_BD, autocommit=True, row_factory=dict_row)


async def _planifier(numero_id: str, a: datetime | None = None) -> None:
    # lock : jamais deux envois du même numéro en même temps ; queueing_lock : une seule tâche
    # en attente par numéro (si elle existe déjà, elle prendra le message à son heure).
    tache = envoyer_whatsapp.configure(
        lock=f"envoi:{numero_id}", queueing_lock=f"envoi:{numero_id}", schedule_at=a
    )
    with contextlib.suppress(procrastinate.exceptions.AlreadyEnqueued):
        await tache.defer_async(numero_id=numero_id)


@app.task(name=ENVOYER_WHATSAPP)
async def envoyer_whatsapp(numero_id: str) -> str:
    if config.waha_api_key is None:
        return "sans_waha"
    async with httpx.AsyncClient() as http, await _connexion() as cx:
        waha = Waha(http, config.waha_url, config.waha_api_key.get_secret_value())
        resultat = await envoi.envoyer_suivant(
            cx,
            waha,
            numero_id,
            datetime.now(UTC),
            actif=config.envoi_whatsapp_actif,
            dormir=asyncio.sleep,
        )
        if resultat.message_id is not None:  # J10 : son rappel ou sa relance, s'il en faut
            await suivi.planifier_suivi(cx, resultat.message_id, datetime.now(UTC))
    if config.envoi_whatsapp_actif and resultat.prochain is not None:
        await _planifier(numero_id, resultat.prochain)
    return resultat.resultat


@app.periodic(cron="* * * * *", periodic_id="relancer_envois")
@app.task(name="relancer_envois_whatsapp", queueing_lock="relancer_envois_whatsapp")
async def relancer_envois_whatsapp(timestamp: int) -> int:
    if not config.envoi_whatsapp_actif:
        return 0
    async with await _connexion() as cx:
        lignes = await (
            await cx.execute(
                "select distinct c.numero_id from file_envoi f"
                " join messages m on m.id = f.message_id"
                " join conversations c on c.id = m.conversation_id"
                " where f.envoyer_apres <= now() and (f.verrou_jusqua is null"
                " or f.verrou_jusqua < now())"
            )
        ).fetchall()
    for ligne in lignes:
        await _planifier(str(ligne["numero_id"]))
    return len(lignes)


@app.periodic(cron="*/15 * * * *", periodic_id="surveiller_numeros")
@app.task(name="surveiller_numeros_whatsapp", queueing_lock="surveiller_numeros_whatsapp")
async def surveiller_numeros_whatsapp(timestamp: int) -> dict[str, int]:
    async with await _connexion() as cx:
        bilan = await envoi.surveiller(cx, datetime.now(UTC))
        bilan["annulations_en_serie"] = await suivi.annulations_en_serie(cx, datetime.now(UTC))
        return bilan


# --- Conversations (J10) ------------------------------------------------------------------------
# Les rappels et relances dus partent en file chaque minute (la file anti-blocage décide de
# l'heure exacte). La réponse d'un humain passe par la même file que celle de l'agent.


@app.periodic(cron="* * * * *", periodic_id="relancer_suivis")
@app.task(name="relancer_suivis_whatsapp", queueing_lock="relancer_suivis_whatsapp")
async def relancer_suivis_whatsapp(timestamp: int) -> dict[str, int]:
    async with await _connexion() as cx:
        return await suivi.relancer_dues(cx, datetime.now(UTC))


@app.task(name=REPONDRE_HUMAIN, retry=procrastinate.RetryStrategy(max_attempts=3))
async def repondre_humain(conversation_id: str, texte: str, reference: str) -> str:
    async with await _connexion() as cx:
        conversation = await (
            await cx.execute(
                "select c.client_id, c.commande_id, c.numero_id, n.boutique_id,"
                " b.organisation_id from conversations c"
                " join numeros_whatsapp n on n.id = c.numero_id"
                " join boutiques b on b.id = n.boutique_id where c.id = %s",
                (conversation_id,),
            )
        ).fetchone()
        if conversation is None:
            return "introuvable"
        programme = await envoi.programmer(
            cx,
            boutique_id=conversation["boutique_id"],
            client_id=conversation["client_id"],
            conversation_id=conversation_id,
            commande_id=conversation["commande_id"],
            usage="humain",
            texte=texte,
            reference=reference,
            auteur="humain",
            maintenant=datetime.now(UTC),
        )
        if programme.message_id is None:
            return programme.refus or "refuse"
        # Un humain a répondu : la conversation n'attend plus personne.
        await alertes.regler(
            cx, conversation["organisation_id"], ("humain_requis",), conversation_id
        )
    if config.envoi_whatsapp_actif:
        await _planifier(str(conversation["numero_id"]), programme.envoyer_apres)
    return "en_file"
