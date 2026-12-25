"""Worker : exécute les tâches de la file Procrastinate (schéma Postgres « taches »)."""

import sys
from typing import Any

import procrastinate
from konfirm_api.config import lire_config
from konfirm_api.file import INGERER_COMMANDE, creer_file
from konfirm_api.surveillance import demarrer_sentry

from konfirm_workers import ingestion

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
