"""J08 : adaptateur WhatsApp (WAHA) — signature HMAC, lecture des événements, appels HTTP."""

import asyncio
import json
from typing import Any

import httpx
import pytest
from konfirm_integrations.telephone import pour_whatsapp
from konfirm_integrations.whatsapp import Refus, lire_evenement, verifier_signature
from konfirm_integrations.whatsapp.evenements import (
    AccuseReception,
    ChangementStatut,
    Limites,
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
    # Bénin : WhatsApp garde l'ancien numéro à 8 chiffres ; Konfirm, celui à 10 chiffres
    assert telephone_de("22957000031:12@s.whatsapp.net") == "+2290157000031"
    assert telephone_de("2290157000031@c.us") == "+2290157000031"
    assert pour_whatsapp("+2290157000031") == "22957000031"
    assert pour_whatsapp("+2250707123456") == "2250707123456"
    for pas_un_tel in ("123456789@lid", "120363@g.us", "status@broadcast", "0707@c.us", "", None):
        assert telephone_de(pas_un_tel) is None
    assert est_lid("123456789@lid") and not est_lid("2250707123456@c.us")
    assert est_discussion_privee("123456789@lid") and est_discussion_privee("2250707123456@c.us")
    assert not est_discussion_privee("120363000000@g.us")


def evenement(payload: dict[str, Any], event: str = "message") -> dict[str, Any]:
    return {"id": "evt_1", "event": event, "session": "kabc", "payload": payload}


def test_message_ecrit_depuis_le_telephone_connecte() -> None:
    lu = lire_evenement(evenement(
        {"id": "true_A", "from": "2250700000099@c.us", "to": "2250707123456@c.us",
         "fromMe": True, "body": "ok", "timestamp": 1},
        "message.any",
    ))  # fmt: skip
    assert isinstance(lu.contenu, MessageRecu)
    assert lu.contenu.de == "2250707123456@c.us" and lu.contenu.de_moi and lu.contenu.texte == "ok"
    recu = lire_evenement(evenement({"id": "m1", "from": "1@lid", "body": "Oui"}, "message.any"))
    assert isinstance(recu.contenu, MessageRecu) and not recu.contenu.de_moi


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
    assert crochet["events"] == ["message.any", "session.status", "message.ack"]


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


# --- J09 : signaux de WhatsApp, coches, attitude humaine, erreurs -----------------------------


def test_limites_whatsapp_dans_session_status() -> None:
    donnees = {
        "status": "WORKING",
        "data": {
            "messageCapping": {"cappingStatus": "FIRST_WARNING", "cycleEnd": 1798757999},
            "reachoutTimelock": {"isActive": True, "timeEnforcementEnds": 1798700000},
        },
    }
    ev = lire_evenement(evenement(donnees, "session.status"))
    assert isinstance(ev.contenu, ChangementStatut)
    limites = ev.contenu.limites
    assert limites is not None
    assert (limites.capping, limites.verrou_actif) == ("FIRST_WARNING", True)
    assert limites.fin_cycle is not None and int(limites.fin_cycle.timestamp()) == 1798757999
    assert limites.fin_verrou is not None and int(limites.fin_verrou.timestamp()) == 1798700000
    # sans données : pas de limites
    sans = lire_evenement(evenement({"status": "WORKING", "data": None}, "session.status"))
    assert isinstance(sans.contenu, ChangementStatut) and sans.contenu.limites is None


def test_accuses_de_reception_de_nos_messages() -> None:
    livre = {"id": "true_123@lid_AAA", "fromMe": True, "ack": 2, "ackName": "DEVICE"}
    assert lire_evenement(evenement(livre, "message.ack")).contenu == AccuseReception(
        "true_123@lid_AAA", 2
    )
    # les coches des messages du client ne nous regardent pas
    assert lire_evenement(evenement({**livre, "fromMe": False}, "message.ack")).contenu is None


def test_vu_frappe_presence_et_limites() -> None:
    faux = Faux()
    appeler(faux, lambda w: w.vu("kabc", "123@lid"))
    appeler(faux, lambda w: w.ecrire("kabc", "123@lid", True))
    appeler(faux, lambda w: w.ecrire("kabc", "123@lid", False))
    appeler(faux, lambda w: w.presence("kabc", True))
    appeler(faux, lambda w: w.presence("kabc", False))
    assert [(a[0], a[1], a[3]) for a in faux.appels] == [
        ("POST", "/api/sendSeen", {"session": "kabc", "chatId": "123@lid"}),
        ("POST", "/api/startTyping", {"session": "kabc", "chatId": "123@lid"}),
        ("POST", "/api/stopTyping", {"session": "kabc", "chatId": "123@lid"}),
        ("POST", "/api/kabc/presence", {"presence": "online"}),
        ("POST", "/api/kabc/presence", {"presence": "offline"}),
    ]
    faux.reponses[("GET", "/api/sessions/kabc/capping")] = httpx.Response(
        200, json={"cappingStatus": "CAPPED", "cycleEnd": 1798757999}
    )
    faux.reponses[("GET", "/api/sessions/kabc/timelock")] = httpx.Response(
        200, json={"isActive": False, "timeEnforcementEnds": None}
    )
    limites = appeler(faux, lambda w: w.limites("kabc"))
    assert isinstance(limites, Limites)
    assert (limites.capping, limites.verrou_actif, limites.fin_verrou) == ("CAPPED", False, None)


def test_actualiser_le_webhook_d_une_session_existante() -> None:
    faux = Faux()
    assert appeler(faux, lambda w: w.actualiser_webhook("kabc", {"n": "1"}, "http://api/x"))
    methode, chemin, _, corps = faux.appels[0]
    assert (methode, chemin) == ("PUT", "/api/sessions/kabc")
    assert "message.ack" in corps["config"]["webhooks"][0]["events"]


@pytest.mark.parametrize(
    ("statut", "corps", "motif"),
    [
        (500, '{"exception":{"message":"server returned error 463"}}', "erreur_463"),
        (500, "failed: server returned error 475", "erreur_475"),
        (401, '{"message":"Unauthorized"}', "erreur_401"),
        (403, "forbidden", "erreur_403"),
        (429, "too many requests", "erreur_429"),
        (500, "boom", "autre"),
    ],
)
def test_erreurs_d_envoi_classees(statut: int, corps: str, motif: str) -> None:
    faux = Faux()
    faux.reponses[("POST", "/api/sendText")] = httpx.Response(statut, text=corps)
    with pytest.raises(EchecWaha) as erreur:
        appeler(faux, lambda w: w.envoyer("kabc", "123@lid", "Bonjour"))
    assert erreur.value.motif == motif
    assert not erreur.value.incertain


def test_envoi_sans_reponse_est_incertain_jamais_renvoye() -> None:
    def coupe(r: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("plus de réponse", request=r)

    def refuse(r: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refusé", request=r)

    for transport, incertain in ((coupe, True), (refuse, False)):

        async def deroule(t: Any = transport) -> None:
            async with httpx.AsyncClient(transport=httpx.MockTransport(t)) as http:
                await Waha(http, "http://waha:3000", "cle", CLE).envoyer("k", "1@lid", "x")

        with pytest.raises(EchecWaha) as erreur:
            asyncio.run(deroule())
        assert erreur.value.incertain is incertain
        assert erreur.value.motif == ("incertain" if incertain else "injoignable")
