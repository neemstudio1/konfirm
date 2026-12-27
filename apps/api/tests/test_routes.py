"""J03 et J04 par l'API : équipe, invitations, journal, configuration."""

from datetime import timedelta
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from konfirm_api.routes import comptes


@pytest.fixture
def emails(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Les e-mails « envoyés » : rien ne part vers Brevo pendant les tests."""
    envoyes: list[dict[str, Any]] = []

    def faux_envoi(modele: str, destinataire: str, variables: dict[str, str]) -> str:
        envoyes.append({"modele": modele, "a": destinataire, **variables})
        return "id-test"

    monkeypatch.setattr(comptes, "envoyer_email", faux_envoi)
    return envoyes


def jeton_du_lien(email: dict[str, Any]) -> str:
    return str(email["lien"]).rsplit("/", 1)[1]


def test_inviter_puis_accepter_rattache_le_membre(
    personne: Any, emails: list[dict[str, Any]]
) -> None:
    p = personne("p@exemple.com")
    org = p.creer_organisation("Neem Shop")
    assert (
        p.post("/invitations", {"email": "Conf@Exemple.com", "role": "confirmatrice"}).status_code
        == 201
    )
    assert emails[0]["a"] == "conf@exemple.com" and emails[0]["organisation"] == "Neem Shop"
    assert emails[0]["role"] == "confirmatrice"
    # une seule invitation en attente par adresse
    assert (
        p.post("/invitations", {"email": "conf@exemple.com", "role": "livreur"}).status_code == 409
    )

    c = personne("conf@exemple.com", "google")
    reponse = c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])})
    assert reponse.status_code == 200 and reponse.json()["organisation_id"] == org
    c.organisation = org
    courante = c.get("/organisations/courante").json()
    assert courante["role"] == "confirmatrice"
    assert "configuration.voir" in courante["droits"]
    assert "configuration.modifier" not in courante["droits"]
    # le lien ne marche qu'une fois
    assert c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])}).status_code == 409


def test_invitation_acceptee_avec_une_autre_adresse_refusee(
    personne: Any, emails: list[dict[str, Any]]
) -> None:
    p = personne("p@exemple.com")
    p.creer_organisation()
    p.post("/invitations", {"email": "conf@exemple.com", "role": "confirmatrice"})
    intrus = personne("autre@gmail.com", "google")
    reponse = intrus.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])})
    assert reponse.status_code == 403
    assert "autre adresse" in reponse.json()["detail"]


def test_invitation_expiree_refusee(
    api: TestClient, personne: Any, emails: list[dict[str, Any]]
) -> None:
    p = personne("p@exemple.com")
    p.creer_organisation()
    p.post("/invitations", {"email": "conf@exemple.com", "role": "confirmatrice"})
    with psycopg.connect(api.url_bd, autocommit=True) as cx:  # type: ignore[attr-defined]
        cx.execute("update invitations set expire_le = now() - %s", (timedelta(minutes=1),))
    c = personne("conf@exemple.com")
    reponse = c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])})
    assert reponse.status_code == 410


def test_renvoyer_donne_un_nouveau_lien_et_tue_l_ancien(
    personne: Any, emails: list[dict[str, Any]]
) -> None:
    p = personne("p@exemple.com")
    p.creer_organisation()
    p.post("/invitations", {"email": "conf@exemple.com", "role": "confirmatrice"})
    invitation = p.get("/invitations").json()[0]
    assert p.post(f"/invitations/{invitation['id']}/renvoyer").status_code == 200
    c = personne("conf@exemple.com")
    assert c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])}).status_code == 404
    assert c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[1])}).status_code == 200


def test_le_livreur_n_accede_pas_a_l_equipe(personne: Any, emails: list[dict[str, Any]]) -> None:
    p = personne("p@exemple.com")
    org = p.creer_organisation()
    p.post("/invitations", {"email": "liv@exemple.com", "role": "livreur"})
    liv = personne("liv@exemple.com")
    liv.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])})
    liv.organisation = org
    assert liv.get("/equipe").status_code == 403
    assert liv.get("/config/marches").status_code == 403
    assert liv.get("/config/comptes").status_code == 403
    assert (
        liv.post("/invitations", {"email": "x@exemple.com", "role": "livreur"}).status_code == 403
    )
    assert len(p.get("/equipe").json()) == 2


def test_role_change_par_la_direction_et_journalise(
    personne: Any, emails: list[dict[str, Any]]
) -> None:
    p = personne("p@exemple.com")
    org = p.creer_organisation()
    p.post("/invitations", {"email": "c@exemple.com", "role": "confirmatrice"})
    c = personne("c@exemple.com")
    c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])})
    c.organisation = org
    membre_c = next(m for m in p.get("/equipe").json() if m["email"] == "c@exemple.com")
    moi = next(m for m in p.get("/equipe").json() if m["email"] == "p@exemple.com")
    # la confirmatrice ne change pas les rôles ; personne ne change son propre accès
    assert c.patch(f"/equipe/{moi['id']}", {"actif": False}).status_code == 403
    assert p.patch(f"/equipe/{moi['id']}", {"role": "livreur"}).status_code == 400
    assert p.patch(f"/equipe/{membre_c['id']}", {"role": "logistique"}).status_code == 200
    journal = p.get("/journal").json()
    assert journal[0]["action"] == "modifier" and journal[0]["apres"] == {"role": "logistique"}
    assert journal[0]["email"] == "p@exemple.com"


def test_configuration_par_l_api(personne: Any) -> None:
    p = personne("p@exemple.com")
    p.creer_organisation()
    pays = p.get("/config/pays").json()
    assert len(pays) == 242 and not any(x["deja_cree"] for x in pays)
    assert [x["code"] for x in pays[:2]] == ["CI", "SN"]  # les 15 de départ en tête
    ci = p.post("/config/marches", {"code": "CI"}).json()["id"]
    sn = p.post("/config/marches", {"code": "SN"}).json()["id"]
    assert p.post("/config/marches", {"code": "CI"}).status_code == 409
    assert p.post("/config/marches", {"code": "XX"}).status_code == 422

    p.post("/config/couts-marche", {"marche_id": ci, "livraison": 2500, "colis_refuse": 1500})
    p.post("/config/couts-marche", {"marche_id": sn, "livraison": 2000, "colis_refuse": 1000})
    agence = p.post(
        "/config/agences",
        {"marche_id": ci, "nom": "ML Ship Africa", "livraison": 2000, "colis_refuse": 1000,
         "commission_pct": "3", "frais_par_commande": 200},
    )  # fmt: skip
    assert agence.status_code == 201, agence.text
    couts = {c["code"]: c for c in p.get("/config/couts-pays").json()}
    assert (couts["CI"]["livraison"], couts["CI"]["source"]) == (2200, "agence")
    assert (couts["SN"]["livraison"], couts["SN"]["source"]) == (2000, "marche")

    # un pays en pause sort de la liste des filtres
    p.patch(f"/config/marches/{sn}", {"actif": False})
    assert [m["code"] for m in p.get("/config/marches", params={"actifs": "true"}).json()] == ["CI"]
    assert len(p.get("/config/marches").json()) == 2

    # n'importe quel pays du monde, avec son taux ; fuseau modifiable mais vérifié
    fr = p.post("/config/marches", {"code": "FR", "taux_vers_xof": "655.957"})
    assert fr.status_code == 201, fr.text
    us = p.post("/config/marches", {"code": "US"}).json()["id"]
    assert p.patch(f"/config/marches/{us}", {"fuseau": "America/Chicago"}).status_code == 200
    assert p.patch(f"/config/marches/{us}", {"fuseau": "Lune/Base"}).status_code == 422
    m = {x["code"]: x for x in p.get("/config/marches").json()}
    assert (m["FR"]["devise"], m["FR"]["fuseau"], float(m["FR"]["taux_vers_xof"])) == (
        "EUR", "Europe/Paris", 655.957,
    )  # fmt: skip
    assert m["US"]["fuseau"] == "America/Chicago" and m["US"]["langue"] == "en"
    assert {x["code"] for x in p.get("/config/pays").json() if x["deja_cree"]} == {
        "CI", "SN", "FR", "US",
    }  # fmt: skip
    p.patch(f"/config/marches/{us}", {"actif": False})

    assert (
        p.post(
            "/config/boutiques",
            {"nom": "Neem", "domaine_shopify": "neem.myshopify.com", "marches": ["CI"]},
        ).status_code
        == 201
    )
    boutique = p.get("/config/boutiques").json()[0]
    assert (boutique["marches"], boutique["etat"]) == (["CI"], "en_attente")
    assert "jeton_acces_chiffre" not in boutique
    # un pays absent des marchés de l'organisation est refusé
    assert p.patch(f"/config/boutiques/{boutique['id']}", {"marches": ["MA"]}).status_code == 422
    assert (
        p.patch(f"/config/boutiques/{boutique['id']}", {"marches": ["CI", "SN"]}).status_code == 200
    )
    assert p.get("/config/boutiques").json()[0]["marches"] == ["CI", "SN"]
    assert (
        p.post(
            "/config/comptes", {"marche_id": ci, "type": "mobile_money", "nom": "Wave CI"}
        ).status_code
        == 201
    )
    assert p.patch("/config/reglages", {"seuil_low": 12000}).status_code == 200
    assert p.get("/config/reglages").json()["seuil_low"] == 12000
    assert p.patch("/config/reglages", {"seuil_low": 40000}).status_code == 422
    assert p.put("/config/objectifs/2027-01-15", {"benefice_vise": 3_000_000}).status_code == 200
    assert p.get("/config/objectifs").json()[0]["mois"] == "2027-01-01"


def test_la_confirmatrice_lit_la_configuration_sans_la_modifier(
    personne: Any, emails: list[dict[str, Any]]
) -> None:
    p = personne("p@exemple.com")
    org = p.creer_organisation()
    ci = p.post("/config/marches", {"code": "CI"}).json()["id"]
    p.post("/invitations", {"email": "c@exemple.com", "role": "confirmatrice"})
    c = personne("c@exemple.com")
    c.post("/invitations/accepter", {"jeton": jeton_du_lien(emails[0])})
    c.organisation = org
    assert c.get("/config/marches").status_code == 200
    assert c.patch(f"/config/marches/{ci}", {"actif": False}).status_code == 403
    assert c.get("/config/comptes").status_code == 403
