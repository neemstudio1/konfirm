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
from dataclasses import dataclass

import procrastinate
from konfirm_api.file import FILE_ENVOI, FILE_FOND, FILE_RECEPTION

journal = logging.getLogger("konfirm.worker")

ATTENTE_S = 15.0


@dataclass(frozen=True)
class File:
    nom: str
    places: int  # tâches menées en même temps dans cette file
    releve_s: float = 5.0  # sans avis de la base, on regarde s'il y a du travail à ce rythme


# Une file par sorte de travail, chacune avec ses places : un gros travail dans l'une ne fait
# jamais attendre les autres. Les envois d'un même numéro restent un par un (verrou
# « envoi:<numéro> »), les messages d'un même client aussi (verrou dans whatsapp). L'envoi se joue
# par étapes de quelques secondes (vu, en train d'écrire…) : sa file est relevée chaque seconde.
# « default » : les tâches déposées avant les trois files, traitées avec le fond.
FILES = (
    File(FILE_RECEPTION, places=4),
    File(FILE_ENVOI, places=4, releve_s=1.0),
    File(FILE_FOND, places=2),
)
FILES_DU_FOND = (FILE_FOND, "default")
# Connexions de la file Procrastinate : l'écoute de chaque file, plus 2 pour prendre et clore les
# tâches. Les tâches, elles, puisent dans leur propre stock (konfirm_workers.bd) : Supabase
# n'accepte que 15 connexions, tous services confondus.
CONNEXIONS_FILE = len(FILES) + 2


def options(f: File) -> dict[str, object]:
    return {
        "queues": list(FILES_DU_FOND) if f.nom == FILE_FOND else [f.nom],
        "name": f"worker-{f.nom}",
        "concurrency": f.places,
        "fetch_job_polling_interval": f.releve_s,
        "install_signal_handlers": False,
    }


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
                travaux = [
                    asyncio.ensure_future(app.run_worker_async(**options(f)))  # type: ignore[arg-type]
                    for f in FILES
                ]
                fin = asyncio.ensure_future(arret.wait())
                try:
                    await asyncio.wait({*travaux, fin}, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    fin.cancel()
                # Arrêt demandé, ou une file tombée : on arrête les autres (Procrastinate finit
                # les tâches en cours), puis on relance tout ensemble.
                for travail in travaux:
                    if not travail.done():
                        travail.cancel()
                for travail in travaux:
                    with contextlib.suppress(asyncio.CancelledError):
                        await travail
                if arret.is_set():
                    return
                for travail in travaux:
                    if not travail.cancelled():
                        travail.result()  # remonte l'erreur d'une file, s'il y en a une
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
