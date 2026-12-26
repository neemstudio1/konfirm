"""Worker : exécute les tâches de la file Procrastinate (schéma Postgres « taches »)."""

import sys
from typing import Any

import procrastinate
from konfirm_api.config import lire_config
from konfirm_api.file import IMPORTER_HISTORIQUE, INGERER_COMMANDE, creer_file
from konfirm_api.surveillance import demarrer_sentry
from konfirm_integrations.chiffrement import Coffre
from konfirm_integrations.shopify.oauth import Appli

from konfirm_workers import historique, ingestion

config = lire_config()
if config.database_url is None:
    sys.exit("DATABASE_URL manque dans le fichier .env : le worker ne peut pas démarrer.")
demarrer_sentry("worker", config)
URL_BD = config.database_url.get_secret_value()

app = creer_file(URL_BD)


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


# Une coupure (worker relancé, base injoignable) : la tâche est rejouée et repart du curseur.
@app.task(
    name=IMPORTER_HISTORIQUE,
    retry=procrastinate.RetryStrategy(max_attempts=5, exponential_wait=10),
)
async def importer_historique(import_id: str) -> str:
    appli, coffre = _appli_et_coffre()
    return await historique.importer_depuis_file(URL_BD, appli, coffre, import_id)
