"""J03 : toute requête exige un jeton Supabase valide ; chacun ne voit que son organisation."""

import time
from typing import Any

import jwt
import pytest
from aide_api import CLE_AUTRE_PROJET, SUPABASE, jeton
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from konfirm_api.main import app
from konfirm_api.routes_publiques import ROUTES_PUBLIQUES
from konfirm_api.securite import utilisateur_courant


def dependances(dependant: Any) -> set[Any]:
    trouvees = {dependant.call}
    for d in dependant.dependencies:
        trouvees |= dependances(d)
    return trouvees


def test_garde_toute_route_exige_un_jeton_sauf_les_routes_publiques() -> None:
    """Protège toutes les tâches suivantes : une nouvelle route sans jeton fait échouer ce test."""
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        protegee = utilisateur_courant in dependances(route.dependant)
        assert protegee != (route.path in ROUTES_PUBLIQUES), route.path
    # J05 : retour OAuth et webhooks de Shopify, protégés par leur signature HMAC.
    # J08 : webhooks de WAHA, protégés par leur signature HMAC.
    assert {"/sante", "/shopify/retour", "/webhooks/shopify", "/webhooks/waha"} == ROUTES_PUBLIQUES


def test_sante_reste_publique(api: TestClient) -> None:
    assert api.get("/sante").status_code == 200


@pytest.mark.parametrize("chemin", ["/moi", "/organisations", "/equipe", "/config/marches"])
def test_sans_jeton_401(api: TestClient, chemin: str) -> None:
    reponse = api.get(chemin)
    assert reponse.status_code == 401
    assert reponse.headers["www-authenticate"] == "Bearer"


def test_jetons_refuses(api: TestClient, personne: Any) -> None:
    p = personne("p@exemple.com")
    mauvais = {
        "expiré": jeton(p.uid, p.email, expire_dans=-120),
        "autre projet": jeton(p.uid, p.email, cle=CLE_AUTRE_PROJET),
        "autre audience": jeton(p.uid, p.email, aud="anon"),
        "autre émetteur": jeton(p.uid, p.email, iss="https://autre.supabase.co/auth/v1"),
        "modifié": jeton(p.uid, p.email)[:-4] + "AAAA",
        "symétrique": jwt.encode(
            {"sub": str(p.uid), "aud": "authenticated", "iss": f"{SUPABASE}/auth/v1"},
            "s" * 64,
            algorithm="HS256",
            headers={"kid": "cle-test"},
        ),
        "n'importe quoi": "abc.def.ghi",
    }
    for raison, j in mauvais.items():
        reponse = api.get("/moi", headers={"Authorization": f"Bearer {j}"})
        assert reponse.status_code == 401, raison
        assert "detail" in reponse.json() and j not in reponse.text, raison
    assert api.get("/moi", headers={"Authorization": "Basic abc"}).status_code == 401
    assert p.get("/moi").status_code == 200


def test_horloge_de_supabase_en_avance_de_quelques_secondes(api: TestClient, personne: Any) -> None:
    """Un PC peut retarder de quelques secondes : le jeton paraît émis « dans le futur »."""
    p = personne("p@exemple.com")
    en_avance = jeton(p.uid, p.email, decalage=5)
    assert api.get("/moi", headers={"Authorization": f"Bearer {en_avance}"}).status_code == 200
    trop_tot = jeton(p.uid, p.email, decalage=300, nbf=int(time.time()) + 300)
    assert api.get("/moi", headers={"Authorization": f"Bearer {trop_tot}"}).status_code == 401


def test_compte_google_accepte_et_ne_voit_que_son_organisation(personne: Any) -> None:
    g = personne("koffi@gmail.com", "google", {"full_name": "Koffi Yao"})
    autre = personne("awa@exemple.com")
    g.creer_organisation("Koffi Shop")
    autre.creer_organisation("Awa Shop")
    moi = g.get("/moi").json()
    assert moi["fournisseurs"] == ["google"]
    assert moi["profil"]["nom"] == "Koffi Yao"
    assert [o["nom"] for o in moi["organisations"]] == ["Koffi Shop"]
    assert [o["role"] for o in g.get("/organisations").json()] == ["proprietaire"]


def test_l_organisation_d_un_autre_est_refusee_par_l_api(personne: Any) -> None:
    a = personne("a@exemple.com")
    b = personne("b@exemple.com")
    a.creer_organisation()
    org_b = b.creer_organisation()
    b.post("/config/marches", {"code": "SN"})
    # A demande l'organisation de B : la table membres dit non.
    a.organisation = org_b
    for chemin in ("/equipe", "/config/marches", "/organisations/courante", "/journal"):
        assert a.get(chemin).status_code == 403, chemin
    assert a.post("/config/marches", {"code": "CI"}).status_code == 403


def test_sans_organisation_choisie_400(personne: Any) -> None:
    p = personne("p@exemple.com")
    p.creer_organisation()
    p.organisation = None
    assert p.get("/equipe").status_code == 400
