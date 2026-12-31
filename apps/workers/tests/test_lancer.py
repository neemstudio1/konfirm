"""Le worker est relancé quand il tombe, et ne s'arrête que si on le lui demande."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any, cast

import procrastinate
import pytest
from konfirm_workers.lancer import tourner


class FausseApp:
    """Les `pannes` premiers lancements tombent ; le suivant tourne jusqu'à l'arrêt demandé."""

    def __init__(self, pannes: list[Exception | None], arret: asyncio.Event) -> None:
        self.pannes = pannes
        self.arret = arret
        self.lancements = 0
        self.annule = False

    @asynccontextmanager
    async def open_async(self) -> AsyncIterator[None]:
        yield

    async def run_worker_async(self, **options: Any) -> None:
        # Les signaux sont au lanceur ; plusieurs tâches à la fois : une réception n'attend
        # jamais derrière un envoi qui « écrit ».
        assert options == {"install_signal_handlers": False, "concurrency": 4}
        self.lancements += 1
        if self.lancements <= len(self.pannes):
            panne = self.pannes[self.lancements - 1]
            if panne is not None:
                raise panne
            return  # Procrastinate s'arrête « proprement » quand la base ne répond plus
        self.arret.set()  # le worker tourne ; on demande l'arrêt
        try:
            await asyncio.sleep(3600)
        except asyncio.CancelledError:
            self.annule = True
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


def test_relance_apres_panne_et_apres_arret_tout_seul(caplog: pytest.LogCaptureFixture) -> None:
    app, attentes = derouler([procrastinate.exceptions.ConnectorException("Database error."), None])
    assert app.lancements == 3  # une erreur, un arrêt tout seul, puis il tourne
    assert attentes == [7, 7]
    assert "ConnectorException" in caplog.text
    assert "arrêt inattendu" in caplog.text


def test_arret_demande_ne_relance_pas() -> None:
    app, attentes = derouler([])
    assert app.lancements == 1
    assert app.annule  # Procrastinate a reçu l'ordre de finir proprement
    assert attentes == []
