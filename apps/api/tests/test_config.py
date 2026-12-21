import pytest
from konfirm_api.config import Config
from pydantic import ValidationError


def test_adresse_publique_par_defaut() -> None:
    assert Config().adresse_publique("/sante") == "http://localhost:8000/sante"


def test_adresse_publique_lue_dans_l_environnement(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("URL_PUBLIQUE_API", " https://exemple.ngrok-free.dev/ ")
    config = Config()
    assert config.url_publique_api == "https://exemple.ngrok-free.dev"
    assert config.adresse_publique("webhooks/shopify/b1") == (
        "https://exemple.ngrok-free.dev/webhooks/shopify/b1"
    )


def test_adresse_publique_refuse_une_valeur_sans_http(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("URL_PUBLIQUE_API", "exemple.ngrok-free.dev")
    with pytest.raises(ValidationError):
        Config()
