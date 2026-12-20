from typing import Any

import httpx
import pytest
from konfirm_api import emails
from konfirm_api.config import lire_config
from konfirm_api.emails import ErreurEmail, Modele, envoyer_email


@pytest.fixture(autouse=True)
def reglages(monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setenv("BREVO_API_KEY", "cle-factice")
    monkeypatch.setenv("EMAIL_EXPEDITEUR", "no-reply@exemple.com")
    lire_config.cache_clear()
    yield
    lire_config.cache_clear()


def repondre(monkeypatch: pytest.MonkeyPatch, code: int, corps: dict[str, str]) -> dict[str, Any]:
    recu: dict[str, Any] = {}

    def faux_post(url: str, **kw: Any) -> httpx.Response:
        recu.update(kw, url=url)
        return httpx.Response(code, json=corps)

    monkeypatch.setattr(httpx, "post", faux_post)
    return recu


def test_envoie_par_brevo(monkeypatch: pytest.MonkeyPatch) -> None:
    recu = repondre(monkeypatch, 201, {"messageId": "<1@brevo>"})
    assert envoyer_email("test", "client@exemple.com", {"prenom": "Awa"}) == "<1@brevo>"
    assert recu["url"] == "https://api.brevo.com/v3/smtp/email"
    assert recu["headers"]["api-key"] == "cle-factice"
    assert recu["json"]["sender"]["email"] == "no-reply@exemple.com"
    assert recu["json"]["to"] == [{"email": "client@exemple.com"}]
    assert "Bonjour Awa" in recu["json"]["htmlContent"]


def test_echappe_le_html_des_variables(monkeypatch: pytest.MonkeyPatch) -> None:
    recu = repondre(monkeypatch, 201, {"messageId": "1"})
    envoyer_email("test", "client@exemple.com", {"prenom": "<script>"})
    assert "<script>" not in recu["json"]["htmlContent"]


def test_refus_de_brevo_sans_fuite_de_l_adresse(monkeypatch: pytest.MonkeyPatch) -> None:
    repondre(monkeypatch, 400, {"message": "client@exemple.com invalide"})
    with pytest.raises(ErreurEmail, match="HTTP 400") as erreur:
        envoyer_email("test", "client@exemple.com", {"prenom": "Awa"})
    assert "client@exemple.com" not in str(erreur.value)


def test_variable_manquante(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(emails.MODELES, "x", Modele("s", "$absente"))
    with pytest.raises(ErreurEmail, match="absente"):
        envoyer_email("x", "client@exemple.com", {})


def test_cle_absente(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BREVO_API_KEY")
    lire_config.cache_clear()
    with pytest.raises(ErreurEmail, match="BREVO_API_KEY"):
        envoyer_email("test", "client@exemple.com", {"prenom": "Awa"})
