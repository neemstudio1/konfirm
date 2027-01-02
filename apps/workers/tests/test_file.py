import asyncio
import importlib
from typing import Any, cast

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


def test_chaque_tache_dans_sa_file_et_l_etape_suivante_avance_la_tache_prevue(
    url_bd: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from datetime import UTC, datetime
    from types import SimpleNamespace

    from konfirm_api.routes.shopify import deposer

    migrer(url_bd)
    monkeypatch.setenv("DATABASE_URL", url_bd)
    lire_config.cache_clear()
    module = importlib.reload(importlib.import_module("konfirm_workers.app"))
    plus_tard, avant = datetime(2031, 1, 1, tzinfo=UTC), datetime(2030, 1, 1, tzinfo=UTC)

    async def derouler() -> None:
        async with module.app.open_async():
            # une tâche d'envoi attend le message suivant, prévu plus tard…
            await module._planifier("n1", plus_tard)
            # … l'étape suivante de l'envoi en cours l'avance ; une heure plus tardive ne la
            # recule jamais
            await module._planifier("n1", avant)
            await module._planifier("n1", plus_tard)
            # l'API dépose par nom, dans la bonne file
            requete = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(file=module.app)))
            mettre = deposer(cast(Any, requete))
            await mettre("recevoir_whatsapp", {"evenement": {}})
            await mettre("importer_historique", {"import_id": "x"})

    asyncio.run(derouler())
    lire_config.cache_clear()
    with psycopg.connect(url_bd) as cx:
        taches = cx.execute(
            "select task_name, queue_name, scheduled_at from taches.procrastinate_jobs"
            " where status = 'todo' and task_name <> 'verification' order by id"
        ).fetchall()
    assert taches == [
        ("envoyer_whatsapp", "envoi", avant),
        ("recevoir_whatsapp", "reception", None),
        ("importer_historique", "fond", None),
    ]
