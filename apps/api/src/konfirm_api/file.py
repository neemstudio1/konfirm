"""File de tâches Procrastinate (schéma Postgres « taches »), partagée par l'API et le worker.

L'API dépose les tâches (webhooks reçus) et répond tout de suite ; le worker les exécute.
"""

from typing import Any

import procrastinate
import psycopg

# Noms des tâches : ceux enregistrés par le worker (konfirm_workers.app).
INGERER_COMMANDE = "ingerer_commande"
IMPORTER_HISTORIQUE = "importer_historique"


async def choisir_schema(connexion: psycopg.AsyncConnection[Any]) -> None:
    # Le schéma « public » est exposé par l'API de Supabase : la file n'y vit pas.
    await connexion.execute("set search_path to taches")
    await connexion.commit()


def creer_file(url_bd: str, max_connexions: int = 4) -> procrastinate.App:
    return procrastinate.App(
        connector=procrastinate.PsycopgConnector(
            conninfo=url_bd,
            configure=choisir_schema,
            min_size=1,
            max_size=max_connexions,
        )
    )
