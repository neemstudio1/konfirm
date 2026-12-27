"""J08 : adaptateur WhatsApp (WAHA) — signature HMAC, lecture des événements, appels HTTP."""

import asyncio
import json
from typing import Any

import httpx
import pytest
from konfirm_integrations.whatsapp import Refus, lire_evenement, verifier_signature
from konfirm_integrations.whatsapp.evenements import (
    ChangementStatut,
    MessageRecu,
    est_discussion_privee,
    est_lid,
    signer,
    telephone_de,
)
from konfirm_integrations.whatsapp.waha import EchecWaha, Waha

CLE = "cle-hmac-de-test"


def test_signature_sha512_du_corps_brut() -> None:
    corps = b'{"event":"message"}'
    verifier_signature(corps, signer(corps, CLE), CLE)
    verifier_signature(corps, signer(corps, CLE).upper(), CLE)  # casse indifférente
    for fausse in (None, "", signer(corps, "autre-cle"), signer(corps + b" ", CLE)):
        with pytest.raises(Refus):
            verifier_signature(corps, fausse, CLE)
    with pytest.raises(Refus):  # sans clé réglée : tout est refusé
        verifier_signature(corps, signer(corps, ""), "")


def test_adresses_un_lid_n_est_jamais_un_telephone() -> None:
    assert telephone_de("2250707123456@c.us") == "+2250707123456"
    assert telephone_de("2250707123456@s.whatsapp.net") == "+2250707123456"
    assert telephone_de("2250707123456:12@s.whatsapp.net") == "+2250707123456"
    for pas_un_tel in ("123456789@lid", "120363@g.us", "status@broadcast", "0707@c.us", "", None):
        assert telephone_de(pas_un_tel) is None
    assert est_lid("123456789@lid") and not est_lid("2250707123456@c.us")
    assert est_discussion_privee("123456789@lid") and est_discussion_privee("2250707123456@c.us")
    assert not est_discussion_privee("120363000000@g.us")


def evenement(payload: dict[str, Any], event: str = "message") -> dict[str, Any]:
    return {"id": "evt_1", "event": event, "session": "kabc", "payload": payload}


def test_lecture_des_messages() -> None:
    texte = lire_evenement(evenement({"id": "m1", "from": "1@lid", "body": "Oui", "timestamp": 1}))
    assert isinstance(texte.contenu, MessageRecu)
    assert (texte.contenu.type, texte.contenu.texte, texte.contenu.de) == ("texte", "Oui", "1@lid")
    vocal = lire_evenement(evenement({
        "id": "m2", "from": "1@lid", "hasMedia": True,
        "media": {"url": "http://waha:3000/api/files/x.oga", "mimetype": "audio/ogg; codecs=opus"},
    }))  # fmt: skip
    assert isinstance(vocal.contenu, MessageRecu) and vocal.contenu.type == "vocal"
    photo = lire_evenement(evenement({
        "id": "m3", "from": "1@lid", "hasMedia": True, "body": "la couleur ?",
        "media": {"url": None, "mimetype": "image/jpeg"},
    }))  # fmt: skip
    assert isinstance(photo.contenu, MessageRecu) and photo.contenu.type == "media"
    lieu = lire_evenement(
        evenement({"id": "m4", "from": "1@lid", "location": {"latitude": "5.3", "longitude": -4}})
    )
    assert isinstance(lieu.contenu, MessageRecu)
    assert lieu.contenu.type == "position"
    assert (lieu.contenu.latitude, lieu.contenu.longitude) == (5.3, -4)
    # envoyé par soi, ou événement sans intérêt : ignoré
    assert lire_evenement(evenement({"id": "m5", "from": "1@lid", "fromMe": True})).contenu is None
    assert lire_evenement(evenement({}, "presence.update")).contenu is None
    with pytest.raises(Refus):
        lire_evenement({"event": "message", "payload": {}})


def test_lecture_d_un_changement_d_etat() -> None:
    ev = lire_evenement(
        {**evenement({"status": "WORKING"}, "session.status"), "me": {"id": "2250700@c.us"}}
    )
    assert ev.contenu == ChangementStatut("WORKING", "2250700@c.us")


class Faux:
    def __init__(self) -> None:
        self.appels: list[tuple[str, str, dict[str, str], Any]] = []
        self.chemins_bruts: list[bytes] = []
        self.reponses: dict[tuple[str, str], httpx.Response] = {}

    def __call__(self, r: httpx.Request) -> httpx.Response:
        corps = json.loads(r.content) if r.content else None
        self.appels.append((r.method, r.url.path, dict(r.headers), corps))
        self.chemins_bruts.append(r.url.raw_path)
        return self.reponses.get((r.method, r.url.path), httpx.Response(200, json={}))


def appeler(faux: Faux, action: Any) -> Any:
    async def deroule() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(faux)) as http:
            return await action(Waha(http, "http://waha:3000/", "cle-api", CLE))

    return asyncio.run(deroule())


def test_creation_de_session_avec_webhook_signe_et_cle_api() -> None:
    faux = Faux()
    appeler(faux, lambda w: w.creer_session("kabc", {"numero_id": "n1"}, "http://api:8000/x"))
    methode, chemin, entetes, corps = faux.appels[0]
    assert (methode, chemin, entetes["x-api-key"]) == ("POST", "/api/sessions", "cle-api")
    assert corps["name"] == "kabc" and corps["start"] is True
    assert corps["config"]["metadata"] == {"numero_id": "n1"}
    crochet = corps["config"]["webhooks"][0]
    assert crochet["url"] == "http://api:8000/x" and crochet["hmac"] == {"key": CLE}
    assert crochet["events"] == ["message", "session.status"]


def test_qr_etat_lid_et_fichiers() -> None:
    faux = Faux()
    faux.reponses[("GET", "/api/kabc/auth/qr")] = httpx.Response(
        200, json={"mimetype": "image/png", "data": "iVBOR"}
    )
    assert appeler(faux, lambda w: w.qr("kabc")) == "data:image/png;base64,iVBOR"
    assert faux.appels[-1][2]["accept"] == "application/json"
    faux.reponses[("GET", "/api/sessions/kabc")] = httpx.Response(
        200, json={"status": "WORKING", "me": {"id": "2250700000099@c.us"}}
    )
    etat = appeler(faux, lambda w: w.statut("kabc"))
    assert (etat.statut, etat.telephone) == ("WORKING", "+2250700000099")
    faux.reponses[("GET", "/api/sessions/kinconnue")] = httpx.Response(404)
    assert appeler(faux, lambda w: w.statut("kinconnue")) is None
    # @lid traduit (pn), ou inconnu (pn null)
    faux.reponses[("GET", "/api/kabc/lids/123@lid")] = httpx.Response(
        200, json={"lid": "123@lid", "pn": "2250707123456@c.us"}
    )
    assert appeler(faux, lambda w: w.telephone_du_lid("kabc", "123@lid")) == "+2250707123456"
    assert faux.chemins_bruts[-1] == b"/api/kabc/lids/123%40lid"  # @ écrit %40
    faux.reponses[("GET", "/api/kabc/lids/456@lid")] = httpx.Response(
        200, json={"lid": "456@lid", "pn": None}
    )
    assert appeler(faux, lambda w: w.telephone_du_lid("kabc", "456@lid")) is None
    # fichiers : seulement ceux de WAHA (jamais une adresse venue d'ailleurs)
    faux.reponses[("GET", "/api/files/kabc/m1.oga")] = httpx.Response(
        200, content=b"OggS", headers={"content-type": "audio/ogg"}
    )
    f = appeler(faux, lambda w: w.telecharger("http://localhost:3000/api/files/kabc/m1.oga"))
    assert (f.contenu, f.type_mime) == (b"OggS", "audio/ogg")
    with pytest.raises(EchecWaha):
        appeler(faux, lambda w: w.telecharger("http://pirate.example/secret"))


def test_panne_de_waha_sans_cle_dans_le_message() -> None:
    def panne(r: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refusé")

    async def deroule() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(panne)) as http:
            await Waha(http, "http://waha:3000", "cle-api-secrete", CLE).statut("kabc")

    with pytest.raises(EchecWaha) as erreur:
        asyncio.run(deroule())
    assert "cle-api-secrete" not in str(erreur.value)
