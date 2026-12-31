import asyncio
import importlib

import psycopg
import pytest
from konfirm_api.config import lire_config
from konfirm_db.migrer import migrer


def test_une_tache_est_executee(url_bd: str, monkeypatch: pytest.MonkeyPatch) -> None:
    migrer(url_bd)
    monkeypatch.setenv("DATABASE_URL", url_bd)
    lire_config.cache_clear()
    module = importlib.reload(importlib.import_module("konfirm_workers.app"))

    async def derouler() -> None:
        async with module.app.open_async():
            await module.verification.defer_async()
            await module.app.run_worker_async(wait=False, install_signal_handlers=False)

    asyncio.run(derouler())
    lire_config.cache_clear()
    with psycopg.connect(url_bd) as cx:
        # seulement la tâche de vérification (les tâches périodiques d'envoi tournent aussi)
        statuts = cx.execute(
            "select status::text from taches.procrastinate_jobs where task_name = 'verification'"
        ).fetchall()
    assert statuts == [("succeeded",)]
