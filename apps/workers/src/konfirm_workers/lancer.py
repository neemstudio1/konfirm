"""Lance le worker et le relance s'il tombe (base injoignable, réseau coupé, PC sorti de veille).

Quand la base ne répond plus, Procrastinate arrête son worker comme si on le lui avait demandé :
sans relance, le conteneur reste allumé mais plus rien n'est traité. Seul un arrêt demandé au
lanceur lui-même (Ctrl+C, docker stop, rechargement du code) le termine pour de bon.

Usage : python -m konfirm_workers.lancer
"""

import asyncio
import contextlib
import logging
import signal
from collections.abc import Awaitable, Callable

import procrastinate

journal = logging.getLogger("konfirm.worker")

ATTENTE_S = 15.0
# Tâches menées en même temps. Un envoi « écrit » pendant des secondes (règles 21-26) : la
# réception d'un client ne doit jamais attendre derrière. Les envois d'un même numéro restent un
# par un (verrou « envoi:<numéro> »), les messages d'un même client aussi (verrou dans whatsapp).
CONCURRENCE = 4


async def tourner(
    app: procrastinate.App,
    arret: asyncio.Event,
    attente_s: float = ATTENTE_S,
    dormir: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> None:
    while not arret.is_set():
        cause = "arrêt inattendu"
        try:
            async with app.open_async():
                travail = asyncio.ensure_future(
                    app.run_worker_async(install_signal_handlers=False, concurrency=CONCURRENCE)
                )
                fin = asyncio.ensure_future(arret.wait())
                try:
                    await asyncio.wait({travail, fin}, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    fin.cancel()
                if not travail.done():  # arrêt demandé : Procrastinate finit les tâches en cours
                    travail.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await travail
                    return
                travail.result()  # remonte l'erreur du worker, s'il y en a une
        except Exception as erreur:  # toute panne doit relancer, pas tuer le worker
            cause = type(erreur).__name__
        if arret.is_set():
            return
        journal.warning("Worker arrêté (%s) : nouvel essai dans %.0f s", cause, attente_s)
        attente = asyncio.ensure_future(dormir(attente_s))
        fin = asyncio.ensure_future(arret.wait())
        await asyncio.wait({attente, fin}, return_when=asyncio.FIRST_COMPLETED)
        attente.cancel()
        fin.cancel()


async def _principal() -> None:
    from konfirm_workers.app import app  # après basicConfig : la config est lue à l'import

    arret = asyncio.Event()
    boucle = asyncio.get_running_loop()
    for signe in (signal.SIGINT, signal.SIGTERM):
        boucle.add_signal_handler(signe, arret.set)
    await tourner(app, arret)
    journal.info("Worker arrêté à la demande")


def principal() -> None:
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_principal())


if __name__ == "__main__":
    principal()
