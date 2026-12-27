"""J05 : connexion Shopify (OAuth) et réception des webhooks, par l'API."""

import json
import uuid
from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import parse_qs, urlsplit

import psycopg
import pytest
from fastapi.testclient import TestClient
from faux_shopify import CLE, SECRET, FauxShopify, commande_shopify, signer_corps, signer_requete
from konfirm_api.routes import shopify
from konfirm_integrations.chiffrement import Coffre
from konfirm_integrations.shopify.oauth import Appli
from konfirm_integrations.shopify.securite import signer_state
from psycopg.rows import dict_row

DOMAINE = "kola.myshopify.com"


class Env:
    def __init__(self, api: TestClient, faux: FauxShopify) -> None:
        self.api, self.faux = api, faux
        self.deposees: list[tuple[str, dict[str, Any]]] = []
        self.imports: list[str] = []  # tâches importer_historique déposées
        self.panne_file = False

    def bd(self) -> psycopg.Connection[dict[str, Any]]:
        return psycopg.connect(self.api.url_bd, autocommit=True, row_factory=dict_row)  # type: ignore[attr-defined]

    def lignes(self, requete: str, *params: Any) -> list[dict[str, Any]]:
        with self.bd() as cx:
            return cx.execute(requete, params).fetchall()  # type: ignore[arg-type]


@pytest.fixture
def env(api: TestClient) -> Env:
    faux = FauxShopify()
    e = Env(api, faux)

    async def http() -> AsyncIterator[Any]:
        async with faux.client() as client:
            yield client

    async def mettre(tache: str, arguments: dict[str, Any]) -> None:
        if e.panne_file:
            raise RuntimeError("file en panne")
        if tache == "importer_historique":
            e.imports.append(arguments["import_id"])
        else:
            e.deposees.append((tache, arguments))

    app = api.app  # type: ignore[attr-defined]
    app.dependency_overrides[shopify.appli_shopify] = lambda: Appli("id-client", SECRET)
    app.dependency_overrides[shopify.coffre] = lambda: Coffre(CLE)
    app.dependency_overrides[shopify.client_http] = http
    app.dependency_overrides[shopify.deposer] = lambda: mettre
    return e


def state_de(proprio: Any, domaine: str = DOMAINE) -> str:
    reponse = proprio.post("/shopify/connexion", {"domaine": domaine})
    assert reponse.status_code == 200, reponse.text
    adresse = urlsplit(reponse.json()["adresse"])
    assert adresse.netloc == domaine and adresse.path == "/admin/oauth/authorize"
    return parse_qs(adresse.query)["state"][0]


def revenir(env: Env, state: str, shop: str = DOMAINE, signer: bool = True, **autres: str) -> Any:
    parametres = {
        "code": "code-ok",
        "shop": shop,
        "state": state,
        "timestamp": "1767000000",
        **autres,
    }
    if signer:
        parametres = signer_requete(parametres)
    return env.api.get("/shopify/retour", params=parametres, follow_redirects=False)


def connecter(env: Env, proprio: Any) -> str:
    reponse = revenir(env, state_de(proprio))
    assert reponse.status_code == 303, reponse.text
    assert reponse.headers["location"].endswith("/boutiques?shopify=connectee")
    return str(env.lignes("select id from boutiques")[0]["id"])


@pytest.fixture
def proprio(personne: Any) -> Any:
    p = personne("proprio@kola.ci")
    p.creer_organisation("Kola")
    return p


# --- Connexion ------------------------------------------------------------------------------


def test_connexion_domaine_refuse(env: Env, proprio: Any) -> None:
    for faux in ("kola.com", "https://kola.shopify.com", "kola"):
        assert proprio.post("/shopify/connexion", {"domaine": faux}).status_code == 422


def test_connexion_reservee_a_la_direction(env: Env, proprio: Any, personne: Any) -> None:
    confirmatrice = personne("c@kola.ci")
    with env.bd() as cx:
        cx.execute(
            "insert into membres (organisation_id, utilisateur_id, role)"
            " values (%s, %s, 'confirmatrice')",
            (proprio.organisation, confirmatrice.uid),
        )
    confirmatrice.organisation = proprio.organisation
    assert confirmatrice.post("/shopify/connexion", {"domaine": DOMAINE}).status_code == 403
    assert env.api.post("/shopify/connexion", json={"domaine": DOMAINE}).status_code == 401


def test_connexion_complete(env: Env, proprio: Any) -> None:
    boutique_id = connecter(env, proprio)
    ligne = env.lignes("select * from boutiques where id = %s", boutique_id)[0]
    assert ligne["etat"] == "connectee"
    assert ligne["nom"] == "Kola Nutrition" and ligne["initiales"] == "KN"
    assert str(ligne["organisation_id"]) == proprio.organisation
    assert set(ligne["autorisations"]) == {"read_orders", "read_products"}
    # Les jetons sont remplis, mais illisibles (chiffrés).
    assert ligne["jeton_acces_chiffre"] and "shpat" not in ligne["jeton_acces_chiffre"]
    assert (
        ligne["jeton_rafraichissement_chiffre"]
        and "shprt" not in ligne["jeton_rafraichissement_chiffre"]
    )
    assert Coffre(CLE).dechiffrer(ligne["jeton_acces_chiffre"]) == "shpat_acces_1"
    # Les 4 webhooks sont créés vers l'adresse publique de l'API.
    assert {a["topic"] for a in env.faux.abonnements.values()} == {
        "ORDERS_CREATE",
        "ORDERS_UPDATED",
        "ORDERS_CANCELLED",
        "APP_UNINSTALLED",
    }
    assert {a["uri"] for a in env.faux.abonnements.values()} == {
        "http://localhost:8000/webhooks/shopify"
    }
    # Journal d'audit ; et le navigateur ne lit jamais les jetons.
    assert env.lignes("select action from journal_audit where objet_id = %s", boutique_id) == [
        {"action": "connecter_shopify"}
    ]
    vue = proprio.get("/config/boutiques").json()
    assert vue[0]["etat"] == "connectee"
    assert "jeton" not in json.dumps(vue)


def test_connexion_relancee_pas_de_doublon(env: Env, proprio: Any) -> None:
    connecter(env, proprio)
    connecter(env, proprio)
    assert len(env.lignes("select id from boutiques")) == 1
    assert len(env.faux.abonnements) == 4


@pytest.mark.parametrize(
    "cas",
    [
        "hmac_faux",
        "sans_signature",
        "state_faux",
        "state_expire",
        "autre_domaine",
        "domaine_invalide",
    ],
)
def test_retour_refuse_401_rien_enregistre(env: Env, proprio: Any, cas: str) -> None:
    state = state_de(proprio)
    if cas == "hmac_faux":
        parametres = signer_requete({"code": "code-ok", "shop": DOMAINE, "state": state}, "mauvais")
        reponse = env.api.get("/shopify/retour", params=parametres, follow_redirects=False)
    elif cas == "sans_signature":
        reponse = revenir(env, state, signer=False)
    elif cas == "state_faux":
        reponse = revenir(env, state[:-3] + "AAA")
    elif cas == "state_expire":
        vieux = signer_state(
            Coffre(CLE), uuid.UUID(proprio.organisation), proprio.uid, DOMAINE, maintenant=1_000_000
        )
        reponse = revenir(env, vieux)
    elif cas == "autre_domaine":
        reponse = revenir(env, state, shop="pirate.myshopify.com")
    else:
        reponse = revenir(env, state, shop="kola.myshopify.com.pirate.io")
    assert reponse.status_code == 401
    assert env.lignes("select id from boutiques") == []
    assert env.faux.echanges == 0 and env.faux.abonnements == {}


def test_autorisations_incompletes_connexion_refusee(env: Env, proprio: Any) -> None:
    env.faux.autorisations = "read_orders"
    reponse = revenir(env, state_de(proprio))
    assert reponse.status_code == 303
    assert reponse.headers["location"].endswith("/boutiques?shopify=autorisations")
    assert env.lignes("select id from boutiques") == []


def test_boutique_deja_reliee_a_une_autre_organisation(
    env: Env, proprio: Any, personne: Any
) -> None:
    connecter(env, proprio)
    autre = personne("autre@x.ci")
    autre.creer_organisation("Autre")
    reponse = revenir(env, state_de(autre))
    assert reponse.headers["location"].endswith("/boutiques?shopify=deja_reliee")
    assert [
        str(b["organisation_id"]) for b in env.lignes("select organisation_id from boutiques")
    ] == [proprio.organisation]


# --- Webhooks -------------------------------------------------------------------------------


def envoyer(
    env: Env, sujet: str, corps: dict[str, Any], webhook_id: str, signature: str | None = None
) -> Any:
    brut = json.dumps(corps).encode()
    return env.api.post(
        "/webhooks/shopify",
        content=brut,
        headers={
            "Content-Type": "application/json",
            "X-Shopify-Hmac-Sha256": signature or signer_corps(brut),
            "X-Shopify-Shop-Domain": DOMAINE,
            "X-Shopify-Topic": sujet,
            "X-Shopify-Webhook-Id": webhook_id,
        },
    )


def test_webhook_signature_fausse_401(env: Env, proprio: Any) -> None:
    connecter(env, proprio)
    reponse = envoyer(env, "orders/create", commande_shopify(), "w1", signature="faux")
    assert reponse.status_code == 401
    assert env.deposees == []
    assert env.lignes("select id from webhooks_recus") == []


def test_webhook_mis_en_file_et_doublon_ignore(env: Env, proprio: Any) -> None:
    boutique_id = connecter(env, proprio)
    assert envoyer(env, "orders/create", commande_shopify(), "w1").status_code == 200
    assert envoyer(env, "orders/create", commande_shopify(), "w1").status_code == 200
    assert len(env.deposees) == 1
    tache, arguments = env.deposees[0]
    assert tache == "ingerer_commande"
    assert arguments["boutique_id"] == boutique_id and arguments["sujet"] == "orders/create"
    assert env.lignes("select sujet, doublons from webhooks_recus") == [
        {"sujet": "orders/create", "doublons": 1}
    ]
    journal = proprio.get("/shopify/journal").json()
    assert journal[0]["doublons"] == 1 and journal[0]["boutique"] == "Kola Nutrition"


def test_webhook_file_en_panne_shopify_renverra(env: Env, proprio: Any) -> None:
    connecter(env, proprio)
    env.panne_file = True
    with pytest.raises(RuntimeError):
        envoyer(env, "orders/create", commande_shopify(), "w1")
    # Rien n'est gardé : le renvoi de Shopify ne sera pas pris pour un doublon.
    assert env.lignes("select id from webhooks_recus") == []


def test_app_desinstallee_jetons_effaces(env: Env, proprio: Any) -> None:
    connecter(env, proprio)
    assert envoyer(env, "app/uninstalled", {"id": 1}, "w-desinstalle").status_code == 200
    ligne = env.lignes("select * from boutiques")[0]
    assert ligne["etat"] == "deconnectee" and ligne["deconnectee_le"] is not None
    assert ligne["jeton_acces_chiffre"] is None and ligne["jeton_rafraichissement_chiffre"] is None
    assert ligne["autorisations"] == []
    # Réinstallation : la boutique repasse « connectée ».
    connecter(env, proprio)
    assert env.lignes("select etat from boutiques") == [{"etat": "connectee"}]


def test_webhooks_de_confidentialite_acceptes_et_journalises(env: Env, proprio: Any) -> None:
    connecter(env, proprio)
    for i, sujet in enumerate(("customers/data_request", "customers/redact", "shop/redact")):
        assert envoyer(env, sujet, {"shop_domain": DOMAINE}, f"rgpd-{i}").status_code == 200
    assert len(env.lignes("select id from webhooks_recus")) == 3
    assert env.deposees == []


def test_webhook_boutique_inconnue_ignore(env: Env) -> None:
    assert envoyer(env, "orders/create", commande_shopify(), "w1").status_code == 200
    assert env.deposees == []


# --- Import de l'historique (J06) -------------------------------------------------------------


def test_premiere_connexion_lance_l_import_60_jours(env: Env, proprio: Any) -> None:
    boutique_id = connecter(env, proprio)
    imports = env.lignes("select * from imports_shopify")
    assert len(imports) == 1 and env.imports == [str(imports[0]["id"])]
    assert imports[0]["etat"] == "en_attente"
    assert (imports[0]["au"] - imports[0]["du"]).days == 59  # 60 jours jusqu'à la veille
    vue = proprio.get("/shopify/historique").json()
    assert vue == [
        {
            "boutique_id": boutique_id,
            "limite_60_jours": True,
            "id": str(imports[0]["id"]),
            "du": str(imports[0]["du"]),
            "au": str(imports[0]["au"]),
            "etat": "en_attente",
            "lignes": 0,
            "total": None,
            "erreur": None,
            "maj_le": vue[0]["maj_le"],
        }
    ]
    # Reconnexion pendant l'import : pas de second import.
    connecter(env, proprio)
    assert len(env.lignes("select id from imports_shopify")) == 1


def test_relancer_l_import(env: Env, proprio: Any, personne: Any) -> None:
    boutique_id = connecter(env, proprio)
    adresse = f"/shopify/boutiques/{boutique_id}/historique"
    assert proprio.post(adresse, {}).status_code == 409  # déjà en attente
    with env.bd() as cx:
        cx.execute("update imports_shopify set etat = 'erreur', curseur = '50', lignes = 50")
    reponse = proprio.post(adresse, {})
    assert reponse.status_code == 202, reponse.text
    # l'import en erreur repart de son curseur : pas de nouvel import
    imports = env.lignes("select id, etat::text, curseur from imports_shopify")
    assert imports == [{"id": imports[0]["id"], "etat": "en_attente", "curseur": "50"}]
    assert env.imports[-1] == str(imports[0]["id"])
    with env.bd() as cx:
        cx.execute("update imports_shopify set etat = 'fini'")
    assert proprio.post(adresse, {}).status_code == 202  # import complet, nouveau
    assert len(env.lignes("select id from imports_shopify")) == 2
    # une confirmatrice ne relance rien ; une autre organisation non plus
    confirmatrice = personne("c@kola.ci")
    with env.bd() as cx:
        cx.execute(
            "insert into membres (organisation_id, utilisateur_id, role)"
            " values (%s, %s, 'confirmatrice')",
            (proprio.organisation, confirmatrice.uid),
        )
    confirmatrice.organisation = proprio.organisation
    assert confirmatrice.post(adresse, {}).status_code == 403
    autre = personne("x@autre.ci")
    autre.creer_organisation("Autre")
    assert autre.post(adresse, {}).status_code == 404
