"""Connexions du worker à la base : un seul petit stock, partagé par toutes les tâches.

Supabase (formule actuelle, mode « session ») n'accepte que 15 connexions à la fois, tous services
confondus. Budget : API 6 (requêtes 4, file 2), worker 9 (file Procrastinate 5, tâches 4). Une
tâche qui ne trouve pas de connexion libre attend son tour au lieu d'échouer. Avec une formule
plus large, il suffira de monter ces chiffres.
"""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import AsyncConnectionPool

CONNEXIONS_TACHES = 4
ATTENTE_MAX_S = 120.0  # au-delà, la tâche échoue et Procrastinate la rejoue

Connexion = AsyncConnection[DictRow]

# Un stock par boucle d'événements : les tests en ouvrent une nouvelle à chaque essai.
_stocks: dict[tuple[str, int], AsyncConnectionPool[Connexion]] = {}


async def _stock(url_bd: str) -> AsyncConnectionPool[Connexion]:
    cle = (url_bd, id(asyncio.get_running_loop()))
    stock = _stocks.get(cle)
    if stock is None:
        stock = AsyncConnectionPool(
            url_bd,
            min_size=1,
            max_size=CONNEXIONS_TACHES,
            open=False,
            timeout=ATTENTE_MAX_S,
            connection_class=AsyncConnection[DictRow],
            kwargs={"row_factory": dict_row},
            # Après une coupure réseau, une connexion morte est remplacée, pas rendue.
            check=AsyncConnectionPool.check_connection,
        )
        _stocks[cle] = stock
        await stock.open()
    return stock


@asynccontextmanager
async def connexion(url_bd: str, *, autocommit: bool = True) -> AsyncIterator[Connexion]:
    """Une connexion du stock, rendue à la fin du bloc (validée si tout s'est bien passé, sinon
    annulée), comme une connexion ouverte pour l'occasion."""
    stock = await _stock(url_bd)
    async with stock.connection() as cx:
        await cx.set_autocommit(autocommit)
        yield cx
