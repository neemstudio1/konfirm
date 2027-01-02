"""Le worker est relancé quand il tombe, et ne s'arrête que si on le lui demande."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any, cast

import procrastinate
import pytest
from konfirm_workers.lancer import CONNEXIONS_FILE, tourner


class FausseApp:
    """Trois workers, un par file. Au `pannes` premiers tours, celui de la réception tombe ; au
    suivant, tout tourne jusqu'à l'arrêt demandé."""

    def __init__(self, pannes: list[Exception | None], arret: asyncio.Event) -> None:
        self.pannes = pannes
        self.arret = arret
        self.tours = 0
        self.options: list[dict[str, Any]] = []
        self.annules = 0

    @asynccontextmanager
    async def open_async(self) -> AsyncIterator[None]:
        yield

    async def run_worker_async(self, **options: Any) -> None:
        self.options.append(options)
        if options["name"] == "worker-reception":
            self.tours += 1
            if self.tours <= len(self.pannes):
                panne = self.pannes[self.tours - 1]
                if panne is not None:
                    raise panne
                return  # Procrastinate s'arrête « proprement » quand la base ne répond plus
            self.arret.set()  # tout tourne ; on demande l'arrêt
        try:
            await asyncio.sleep(3600)
        except asyncio.CancelledError:
            self.annules += 1
            raise


def derouler(pannes: list[Exception | None]) -> tuple[FausseApp, list[float]]:
    attentes: list[float] = []

    async def dormir(secondes: float) -> None:
        attentes.append(secondes)

    async def deroule() -> FausseApp:
        arret = asyncio.Event()
        app = FausseApp(pannes, arret)
        await asyncio.wait_for(tourner(cast(Any, app), arret, attente_s=7, dormir=dormir), 5)
        return app

    return asyncio.run(deroule()), attentes


def test_trois_files_chacune_ses_places() -> None:
    app, _ = derouler([])
    commun = {"install_signal_handlers": False}  # les signaux sont au lanceur
    assert app.options == [
        {**commun, "queues": ["reception"], "name": "worker-reception", "concurrency": 4,
         "fetch_job_polling_interval": 5.0},
        {**commun, "queues": ["envoi"], "name": "worker-envoi", "concurrency": 4,
         "fetch_job_polling_interval": 1.0},
        {**commun, "queues": ["fond", "default"], "name": "worker-fond", "concurrency": 2,
         "fetch_job_polling_interval": 5.0},
    ]  # fmt: skip
    assert CONNEXIONS_FILE == 5  # 3 écoutes, 2 pour prendre et clore les tâches


def test_relance_apres_panne_et_apres_arret_tout_seul(caplog: pytest.LogCaptureFixture) -> None:
    app, attentes = derouler([procrastinate.exceptions.ConnectorException("Database error."), None])
    assert app.tours == 3  # une erreur, un arrêt tout seul, puis tout tourne
    assert attentes == [7, 7]
    assert "ConnectorException" in caplog.text
    assert "arrêt inattendu" in caplog.text
    # une file tombée : les deux autres sont arrêtées aussi, puis tout repart ensemble
    assert app.annules >= 4


def test_arret_demande_ne_relance_pas() -> None:
    app, attentes = derouler([])
    assert app.tours == 1
    assert app.annules == 3  # Procrastinate a reçu l'ordre de finir proprement, partout
    assert attentes == []
