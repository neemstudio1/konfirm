from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from konfirm_db.migrer import migrer
from psycopg.rows import dict_row


@pytest.fixture
def bd(url_bd: str) -> Iterator[psycopg.Connection[dict[str, Any]]]:
    migrer(url_bd)
    with psycopg.connect(url_bd, autocommit=True, row_factory=dict_row) as cx:
        yield cx
