"""J08 : numéros WhatsApp par QR code (API) et webhook WAHA signé."""

import json
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from konfirm_api.routes import shopify, whatsapp
from konfirm_integrations.whatsapp.evenements import EtatSession, signer
from psycopg.rows import dict_row
from test_clients import Donnees, membre

CLE = "cle-hmac-de-test"


class FauxWaha:
    def __init__(self) -> None:
        self.sessions: dict[str, dict[str, Any]] = {}
        self.etats: dict[str, EtatSession] = {}
        self.deconnectes: list[str] = []
        self.actualisees: list[str] = []
        self.panne = False

    async def creer_session(self, session: str, meta: dict[str, str], url: str) -> None:
        if self.panne:
            from konfirm_integrations.whatsapp.waha import EchecWaha

            raise EchecWaha("WAHA injoignable")
        self.sessions[session] = {"meta": meta, "url": url}
        self.etats[session] = EtatSession("SCAN_QR_CODE", None)

    async def statut(self, session: str) -> EtatSession | None:
        return self.etats.get(session)

    async def qr(self, session: str) -> str:
        return "data:image/png;base64,QR"

    async def relancer(self, session: str) -> bool:
        if session not in self.sessions:
            return False
        self.etats[session] = EtatSession("SCAN_QR_CODE", None)
        return True

    async def deconnecter(self, session: str) -> None:
        self.deconnectes.append(session)
        self.etats[session] = EtatSession("STOPPED", None)

    async def supprimer(self, session: str) -> None:
        if self.panne:
            from konfirm_integrations.whatsapp.waha import EchecWaha

            raise EchecWaha("WAHA injoignable")
        self.sessions.pop(session, None)
        self.etats.pop(session, None)

    async def actualiser_webhook(self, session: str, meta: dict[str, str], url: str) -> bool:
        if session not in self.sessions:
            return False
        self.actualisees.append(session)
        return True


class Env:
    def __init__(self, api: TestClient) -> None:
        self.api = api
        self.waha = FauxWaha()
        self.deposees: list[tuple[str, dict[str, Any]]] = []
        app = api.app  # type: ignore[attr-defined]

        async def faux_client() -> Any:
            yield self.waha

        async def mettre(tache: str, arguments: dict[str, Any]) -> None:
            self.deposees.append((tache, arguments))

        app.dependency_overrides[whatsapp.client_waha] = faux_client
        app.dependency_overrides[whatsapp.cle_hmac_waha] = lambda: CLE
        app.dependency_overrides[shopify.deposer] = lambda: mettre

    def lignes(self, requete: str, *params: Any) -> list[dict[str, Any]]:
        with psycopg.connect(self.api.url_bd, row_factory=dict_row) as cx:  # type: ignore[attr-defined]
            return cx.execute(requete, params).fetchall()  # type: ignore[arg-type]

    def webhook(self, donnees: dict[str, Any], cle: str = CLE) -> Any:
        corps = json.dumps(donnees).encode()
        return self.api.post(
            "/webhooks/waha",
            content=corps,
            headers={"Content-Type": "application/json", "X-Webhook-Hmac": signer(corps, cle)},
        )


@pytest.fixture
def env(api: TestClient) -> Env:
    return Env(api)


@pytest.fixture
def proprio(personne: Any) -> Any:
    p = personne("proprio@kola.ci")
    p.creer_organisation("Kola")
    return p


@pytest.fixture
def kola(api: Any, proprio: Any) -> Any:
    d = Donnees(api, proprio.organisation)
    boutique, _ = d.boutique("Kola")
    marche = d.un(
        "insert into marches (organisation_id, code) values (%s, 'CI') returning id",
        proprio.organisation,
    )
    d.un(
        "insert into boutique_marches values (%s, %s) returning boutique_id as id", boutique, marche
    )
    return boutique


def test_webhook_signature_fausse_401_et_rien_en_file(env: Env) -> None:
    message = {"event": "message", "session": "kabc",
               "payload": {"id": "m1", "from": "1@lid", "body": "Oui"}}  # fmt: skip
    assert env.webhook(message, "autre-cle").status_code == 401
    corps = json.dumps(message).encode()
    assert env.api.post("/webhooks/waha", content=corps).status_code == 401  # sans en-tête
    assert env.deposees == []
    # signature juste : mis en file tel quel, réponse immédiate
    assert env.webhook(message).status_code == 200
    assert env.deposees == [("recevoir_whatsapp", {"evenement": message})]
    # événement sans intérêt : accepté, pas mis en file
    assert (
        env.webhook({"event": "presence.update", "session": "kabc", "payload": {}}).status_code
        == 200
    )
    assert len(env.deposees) == 1
    # groupes, statuts (stories), chaînes : acceptés mais jamais mis en file (ni leur contenu)
    for ailleurs in ("120363000000000000@g.us", "status@broadcast", "1203630000@newsletter"):
        autre = {**message, "payload": {**message["payload"], "from": ailleurs}}
        assert env.webhook(autre).status_code == 200
    assert len(env.deposees) == 1


def test_connecter_un_numero_par_qr(env: Env, proprio: Any, kola: Any) -> None:
    r = proprio.post(
        "/whatsapp/numeros",
        {"boutique_id": str(kola), "libelle": "Kola CI", "numero": "07 00 00 00 99"},
    )
    assert r.status_code == 201, r.text
    numero_id = r.json()["id"]
    n = env.lignes("select * from numeros_whatsapp")[0]
    assert (n["numero"], n["statut"]) == ("+2250700000099", "en_attente")
    session = env.waha.sessions[n["session_waha"]]
    assert session["meta"] == {
        "organisation_id": proprio.organisation, "boutique_id": str(kola), "numero_id": numero_id,
    }  # fmt: skip
    assert session["url"] == "http://api:8000/webhooks/waha"  # adresse interne, sans tunnel
    # pendant le scan : le QR, relu à chaque fois
    c = proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").json()
    assert c == {"etat": "qr", "qr": "data:image/png;base64,QR"}
    # scanné avec le bon téléphone : connecté
    env.waha.etats[n["session_waha"]] = EtatSession("WORKING", "2250700000099@c.us")
    assert proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").json() == {"etat": "connecte"}
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "connecte"}]
    liste = proprio.get("/whatsapp/numeros").json()
    assert [x["libelle"] for x in liste["numeros"]] == ["Kola CI"]
    assert liste["numeros"][0]["envoyes_aujourdhui"] == 0
    assert liste["boutiques"] == [{"id": str(kola), "nom": "Kola", "connectes": 1}]
    # pause, puis reprise ; déconnexion
    assert proprio.patch(f"/whatsapp/numeros/{numero_id}", {"pause": True}).status_code == 200
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "pause"}]
    assert proprio.patch(f"/whatsapp/numeros/{numero_id}", {"pause": False}).status_code == 200
    assert proprio.post(f"/whatsapp/numeros/{numero_id}/deconnecter").status_code == 200
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "deconnecte"}]
    assert env.waha.deconnectes == [n["session_waha"]]
    # « Recommencer » : de nouveaux QR codes, et le webhook remis à jour (coches, J09)
    assert proprio.post(f"/whatsapp/numeros/{numero_id}/reconnecter").status_code == 200
    assert proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").json()["etat"] == "qr"
    assert env.waha.actualisees == [n["session_waha"]]


def test_numero_beninois_a_10_chiffres_reconnu_au_scan(env: Env, proprio: Any, kola: Any) -> None:
    # Saisi sans « + » ; WhatsApp annonce le même téléphone avec l'ancien numéro à 8 chiffres.
    corps = {"boutique_id": str(kola), "libelle": "Haboo", "numero": "2290157000031"}
    r = proprio.post("/whatsapp/numeros", corps)
    assert r.status_code == 201
    n = env.lignes("select numero, session_waha from numeros_whatsapp")[0]
    assert n["numero"] == "+2290157000031"
    env.waha.etats[n["session_waha"]] = EtatSession("WORKING", "22957000031:12@s.whatsapp.net")
    connexion = proprio.get(f"/whatsapp/numeros/{r.json()['id']}/connexion").json()
    assert connexion == {"etat": "connecte"}
    assert env.waha.deconnectes == []


def test_mauvais_telephone_scanne_coupe_et_signale(env: Env, proprio: Any, kola: Any) -> None:
    corps = {"boutique_id": str(kola), "libelle": "Kola CI", "numero": "+2250700000099"}
    r = proprio.post("/whatsapp/numeros", corps)
    numero_id = r.json()["id"]
    session = env.lignes("select session_waha from numeros_whatsapp")[0]["session_waha"]
    env.waha.etats[session] = EtatSession("WORKING", "2250711111111@c.us")
    c = proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").json()
    assert c == {"etat": "mauvais_numero", "numero_scanne": "+2250711111111"}
    assert env.waha.deconnectes == [session]
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "deconnecte"}]
    # passkey demandée : message clair côté écran
    env.waha.etats[session] = EtatSession("PASSKEY_REQUIRED", None)
    assert proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").json() == {"etat": "passkey"}
    env.waha.etats[session] = EtatSession("FAILED", None)
    assert proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").json() == {"etat": "echec"}


def test_refus_numero_invalide_double_ou_waha_en_panne(env: Env, proprio: Any, kola: Any) -> None:
    corps = {"boutique_id": str(kola), "libelle": "Kola CI", "numero": "+2250700000099"}
    assert proprio.post("/whatsapp/numeros", {**corps, "numero": "12"}).status_code == 422
    assert proprio.post("/whatsapp/numeros", corps).status_code == 201
    assert proprio.post("/whatsapp/numeros", corps).status_code == 409
    env.waha.panne = True
    r = proprio.post("/whatsapp/numeros", {**corps, "numero": "+2250700000098"})
    assert r.status_code == 503
    assert len(env.lignes("select id from numeros_whatsapp")) == 1  # rien gardé


def test_droits_seule_la_direction_connecte_un_numero(
    env: Env, api: Any, personne: Any, proprio: Any, kola: Any
) -> None:
    d = Donnees(api, proprio.organisation)
    conf = membre(personne, proprio, "conf@kola.ci", "confirmatrice", d)
    corps = {"boutique_id": str(kola), "libelle": "Kola CI", "numero": "+2250700000099"}
    assert conf.post("/whatsapp/numeros", corps).status_code == 403
    assert conf.get("/whatsapp/numeros").status_code == 200  # elle voit les numéros
    # une autre organisation ne voit ni ne touche les numéros de Kola
    numero_id = proprio.post("/whatsapp/numeros", corps).json()["id"]
    autre = personne("autre@lumio.ci")
    autre.creer_organisation("Lumio")
    assert autre.get("/whatsapp/numeros").json() == {"numeros": [], "boutiques": []}
    assert autre.get(f"/whatsapp/numeros/{numero_id}/connexion").status_code == 404
    assert autre.post("/whatsapp/numeros", corps).status_code == 404
    # supprimer : ni la confirmatrice, ni une autre organisation
    assert conf.post(f"/whatsapp/numeros/{numero_id}/supprimer").status_code == 403
    assert autre.post(f"/whatsapp/numeros/{numero_id}/supprimer").status_code == 404
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "en_attente"}]


def test_supprimer_un_numero_puis_le_rajouter(env: Env, proprio: Any, kola: Any) -> None:
    corps = {"boutique_id": str(kola), "libelle": "Kola CI", "numero": "+2250700000099"}
    numero_id = proprio.post("/whatsapp/numeros", corps).json()["id"]
    session = env.lignes("select session_waha from numeros_whatsapp")[0]["session_waha"]
    # WAHA en panne : rien ne change
    env.waha.panne = True
    assert proprio.post(f"/whatsapp/numeros/{numero_id}/supprimer").status_code == 503
    env.waha.panne = False
    r = proprio.post(f"/whatsapp/numeros/{numero_id}/supprimer")
    assert r.status_code == 200 and r.json() == {"etat": "supprime"}
    # la session est effacée chez WAHA, le numéro disparaît de l'écran… mais sa ligne reste
    assert session not in env.waha.sessions
    assert proprio.get("/whatsapp/numeros").json()["numeros"] == []
    ligne = env.lignes("select statut, supprime_le from numeros_whatsapp")[0]
    assert ligne["statut"] == "supprime" and ligne["supprime_le"] is not None
    assert "supprimer_whatsapp" in [
        a["action"] for a in env.lignes("select action from journal_audit")
    ]
    # plus rien ne se fait sur un numéro supprimé
    assert proprio.post(f"/whatsapp/numeros/{numero_id}/supprimer").status_code == 404
    assert proprio.get(f"/whatsapp/numeros/{numero_id}/connexion").status_code == 404
    # le même numéro se rajoute : une nouvelle ligne, qui chauffera depuis le début
    nouveau = proprio.post("/whatsapp/numeros", corps)
    assert nouveau.status_code == 201 and nouveau.json()["id"] != numero_id
    assert len(env.lignes("select id from numeros_whatsapp")) == 2
    assert proprio.post("/whatsapp/numeros", corps).status_code == 409  # pas deux fois actif


# --- J09 : santé d'envoi et arrêts ------------------------------------------------------------


def test_sante_d_envoi_dans_la_liste_et_lever_un_arret(env: Env, proprio: Any, kola: Any) -> None:
    corps = {"boutique_id": str(kola), "libelle": "Kola CI", "numero": "0700000099"}
    numero_id = proprio.post("/whatsapp/numeros", corps).json()["id"]
    with psycopg.connect(env.api.url_bd, autocommit=True) as cx:  # type: ignore[attr-defined]
        cx.execute(
            "update numeros_whatsapp set statut = 'connecte', palier = 1,"
            " chauffe_depuis = now() - interval '5 days' where id = %s",
            (numero_id,),
        )
        cx.execute(
            "insert into restrictions_numero (numero_id, type, motif, fin)"
            " values (%s, 'ralentir', 'regle_46', now() + interval '20 hours')",
            (numero_id,),
        )
        arret = cx.execute(
            "insert into restrictions_numero (numero_id, type, motif)"
            " values (%s, 'arret', 'erreur_401') returning id",
            (numero_id,),
        ).fetchone()
        ralenti = cx.execute(
            "select id from restrictions_numero where type = 'ralentir'"
        ).fetchone()
    assert arret is not None and ralenti is not None
    envoi = proprio.get("/whatsapp/numeros").json()["numeros"][0]["envoi"]
    assert (envoi["age_jours"], envoi["palier"], envoi["palier_max"]) == (5, 1, 7)
    # palier 1, ralenti : 5 nouveaux clients par jour et 2 par heure, divisés par 2 ; les
    # réponses n'ont pas de limite
    assert (envoi["nouveaux_max"], envoi["par_heure_max"], envoi["nouveaux_24h"]) == (2, 1, 0)
    assert "envoyes_max" not in envoi
    assert envoi["restriction"]["type"] == "arret"  # le plus grave d'abord
    assert envoi["restriction"]["motif"] == "erreur_401" and envoi["restriction"]["fin"] is None
    assert envoi["prochain_palier_le"] is not None
    # un arrêt qui se lève seul ne se lève pas à la main
    base = f"/whatsapp/numeros/{numero_id}/restrictions"
    assert proprio.post(f"{base}/{ralenti[0]}/lever").status_code == 409
    # l'arrêt « jusqu'à intervention » se lève, une fois, et c'est tracé
    assert proprio.post(f"{base}/{arret[0]}/lever").json() == {"etat": "leve"}
    assert proprio.post(f"{base}/{arret[0]}/lever").json() == {"etat": "deja_leve"}
    actions = [a["action"] for a in env.lignes("select action from journal_audit")]
    assert "lever_arret_whatsapp" in actions
    envoi = proprio.get("/whatsapp/numeros").json()["numeros"][0]["envoi"]
    assert envoi["restriction"]["type"] == "ralentir"
