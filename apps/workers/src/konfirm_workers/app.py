"""File de tâches Procrastinate, rangée dans le schéma Postgres « taches »."""

import sys
from typing import Any

import procrastinate
import psycopg
from konfirm_api.config import lire_config
from konfirm_api.surveillance import demarrer_sentry

config = lire_config()
if config.database_url is None:
    sys.exit("DATABASE_URL manque dans le fichier .env : le worker ne peut pas démarrer.")
demarrer_sentry("worker", config)


async def choisir_schema(connexion: psycopg.AsyncConnection[Any]) -> None:
    # Le schéma « public » est exposé par l'API de Supabase : la file n'y vit pas.
    await connexion.execute("set search_path to taches")
    await connexion.commit()


app = procrastinate.App(
    connector=procrastinate.PsycopgConnector(
        conninfo=config.database_url.get_secret_value(),
        configure=choisir_schema,
        min_size=1,
        max_size=4,
    )
)


@app.task(name="verification")
async def verification() -> str:
    """Tâche sans effet, pour vérifier que la file tourne."""
    return "ok"
