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


@pytest.mark.parametrize("nom", ["TRANSCRIPTION_API_KEY", "AI_KEYS__ELEVENLABS"])
def test_cle_de_transcription_sous_les_deux_noms(monkeypatch: pytest.MonkeyPatch, nom: str) -> None:
    monkeypatch.delenv("TRANSCRIPTION_API_KEY", raising=False)
    monkeypatch.delenv("AI_KEYS__ELEVENLABS", raising=False)
    monkeypatch.setenv(nom, "cle-de-test")
    config = Config()
    assert config.transcription_api_key is not None
    assert config.transcription_api_key.get_secret_value() == "cle-de-test"
    assert config.transcription_fournisseur == "elevenlabs"
    assert "cle-de-test" not in repr(config)  # jamais en clair
