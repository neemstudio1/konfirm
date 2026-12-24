"""Une API branchée sur une base jetable."""

from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from aide_api import Personne, VerificateurDeTest
from aide_bd import creer_compte
from fastapi.testclient import TestClient
from konfirm_api.main import creer_app
from konfirm_api.securite import verificateur
from konfirm_db.migrer import migrer
from psycopg.rows import dict_row


@pytest.fixture
def api(url_bd: str) -> Iterator[TestClient]:
    migrer(url_bd)
    app = creer_app(url_bd)
    app.dependency_overrides[verificateur] = VerificateurDeTest
    with TestClient(app) as client:
        client.url_bd = url_bd  # type: ignore[attr-defined]
        yield client


@pytest.fixture
def personne(api: TestClient) -> Any:
    def creer(
        email: str, fournisseur: str = "email", meta: dict[str, str] | None = None
    ) -> Personne:
        with psycopg.connect(api.url_bd, autocommit=True, row_factory=dict_row) as cx:  # type: ignore[attr-defined]
            uid = creer_compte(cx, email, meta)
        return Personne(api, uid, email, fournisseur)

    return creer
