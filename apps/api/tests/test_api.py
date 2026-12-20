from typing import Any

import pytest
import sentry_sdk
from fastapi import FastAPI
from fastapi.testclient import TestClient
from konfirm_api.config import Config
from konfirm_api.main import app
from konfirm_api.surveillance import demarrer_sentry


def test_sante_repond_ok_et_la_version() -> None:
    reponse = TestClient(app).get("/sante")
    assert reponse.status_code == 200
    assert reponse.json() == {"statut": "ok", "version": "0.1.0"}


def test_sentry_reste_eteint_en_local() -> None:
    config = Config(environnement="local", sentry_dsn="https://cle@exemple.invalid/1")
    assert demarrer_sentry("api", config) is False


def test_sentry_n_envoie_pas_les_donnees_des_clients(monkeypatch: pytest.MonkeyPatch) -> None:
    envois: list[str] = []
    # Fabriqués ici : Sentry joint le code source à la trace, ils ne doivent pas y être écrits.
    tels = [str(700_000_000 + i) for i in range(1, 5)]

    class Transport(sentry_sdk.transport.Transport):
        def capture_envelope(self, envelope: Any) -> None:
            envois.append(envelope.serialize().decode())

    vrai_init = sentry_sdk.init
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: vrai_init(**kw, transport=Transport))
    config = Config(environnement="production", sentry_dsn="https://cle@exemple.invalid/1")
    try:
        assert demarrer_sentry("api", config) is True
        essai = FastAPI()

        @essai.post("/essai")
        async def essai_erreur(corps: dict[str, str]) -> None:
            telephone = corps["tel"]
            raise RuntimeError("panne" if telephone else "")

        TestClient(essai, raise_server_exceptions=False).post(
            f"/essai?tel={tels[0]}",
            json={"tel": tels[1]},
            headers={"x-tel": tels[2], "cookie": f"tel={tels[3]}"},
        )
        sentry_sdk.flush()
    finally:
        vrai_init()
    assert any("panne" in e for e in envois)
    assert not any(tel in e for e in envois for tel in tels)


def test_les_secrets_sont_masques() -> None:
    assert "motdepasse" not in repr(Config(database_url="postgresql://u:motdepasse@h/b"))
