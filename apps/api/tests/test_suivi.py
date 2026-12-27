"""J07 : liste et fiche des commandes, changement de statut tracé, notes, saisie à la main."""

from typing import Any

import pytest
from test_clients import TEL, Donnees, membre


@pytest.fixture
def proprio(personne: Any) -> Any:
    p = personne("proprio@kola.ci")
    p.creer_organisation("Kola")
    return p


@pytest.fixture
def donnees(api: Any, proprio: Any) -> Donnees:
    return Donnees(api, proprio.organisation)


def test_trajet_en_4_arrets_sans_les_commandes_de_test(proprio: Any, donnees: Donnees) -> None:
    kola = donnees.boutique("Kola")
    donnees.commande(kola, TEL, "nouvelle")
    donnees.commande(kola, TEL, "a_traiter")
    donnees.commande(kola, TEL, "reportee")
    donnees.commande(kola, TEL, "livree")
    donnees.commande(kola, TEL, "annulee", "prix")
    donnees.commande(kola, TEL, "nouvelle", en_test=True)  # hors de tout compteur
    r = proprio.get("/commandes").json()
    assert r["total"] == 6 and r["tests"] == 1 and r["commandes_reelles"] == 5
    t = r["trajet"]
    etapes = ("confirmer", "relancer", "route", "livrees", "perdues")
    assert [t[e]["commandes"] for e in etapes] == [2, 1, 0, 1, 1]
    assert t["confirmer"]["montant"] == 30000 and float(t["confirmer"]["part"]) == 40.0
    assert r["par_statut"] == {"nouvelle": 1, "a_traiter": 1, "reportee": 1, "livree": 1,
                               "annulee": 1}  # fmt: skip
    # filtres : étape, statut, recherche
    assert proprio.get("/commandes", params={"etape": "confirmer"}).json()["total"] == 3
    assert proprio.get("/commandes", params={"statut": "reportee"}).json()["total"] == 1
    assert proprio.get("/commandes", params={"q": "Crème"}).json()["total"] == 6
    assert proprio.get("/commandes", params={"q": "inconnu"}).json()["total"] == 0
    assert proprio.get("/commandes", params={"etape": "nulle"}).status_code == 422


def test_changement_de_statut_trace_et_motif(proprio: Any, donnees: Donnees) -> None:
    kola = donnees.boutique("Kola")
    a = donnees.commande(kola, TEL, "nouvelle")
    b = donnees.commande(kola, TEL, "nouvelle")
    # pour annuler, il faut un motif de la liste
    assert (
        proprio.post("/commandes/statut", {"ids": [str(a)], "statut": "annulee"}).status_code == 422
    )
    assert (
        proprio.post(
            "/commandes/statut", {"ids": [str(a)], "statut": "annulee", "motif": "inventé"}
        ).status_code
        == 422
    )
    r = proprio.post("/commandes/statut", {"ids": [str(a), str(b)], "statut": "confirmee"})
    assert r.json() == {"modifiees": 2}
    r = proprio.post("/commandes/statut", {"ids": [str(a)], "statut": "livree"})
    fiche = proprio.get(f"/commandes/{a}").json()
    assert fiche["statut"] == "livree" and fiche["livree_le"] is not None
    h = fiche["historique"]
    assert [(x["ancien"], x["nouveau"], x["par"]) for x in h] == [
        (None, "nouvelle", "import"),
        ("nouvelle", "confirmee", "humain"),
        ("confirmee", "livree", "humain"),
    ]
    assert h[1]["membre"] == "proprio@kola.ci"
    # la date de livraison part avec le statut
    proprio.post(
        "/commandes/statut", {"ids": [str(a)], "statut": "refusee", "motif": "refus_porte"}
    )
    assert proprio.get(f"/commandes/{a}").json()["livree_le"] is None
    # même statut : rien ne change, rien n'est écrit
    assert proprio.post("/commandes/statut", {"ids": [str(b)], "statut": "confirmee"}).json() == {
        "modifiees": 0
    }


def test_notes_reprise_en_main_et_autres_commandes(proprio: Any, donnees: Donnees) -> None:
    kola = donnees.boutique("Kola")
    a = donnees.commande(kola, TEL, "nouvelle")
    donnees.commande(kola, TEL, "livree")
    assert proprio.post(f"/commandes/{a}/notes", {"texte": "  "}).status_code == 422
    assert proprio.post(f"/commandes/{a}/notes", {"texte": "Après 18 h"}).status_code == 201
    assert proprio.patch(f"/commandes/{a}", {"reprise_en_main": True}).status_code == 200
    fiche = proprio.get(f"/commandes/{a}").json()
    assert [(n["texte"], n["auteur"]) for n in fiche["notes"]] == [
        ("Après 18 h", "proprio@kola.ci")
    ]
    assert fiche["reprise_en_main"] is True
    assert [c["statut"] for c in fiche["autres_commandes"]] == ["livree"]
    assert fiche["risque"] == 0  # une seule commande tranchée, livrée


def test_saisie_a_la_main(proprio: Any, donnees: Donnees) -> None:
    kola, produit = donnees.boutique("Kola")
    marche = proprio.post("/config/marches", {"code": "CI"}).json()["id"]
    donnees.un(
        "insert into boutique_marches (boutique_id, marche_id) values (%s, %s)"
        " returning boutique_id as id",
        kola,
        marche,
    )
    assert [p["nom"] for p in proprio.get("/produits", params={"boutique_id": kola}).json()] == [
        "Crème"
    ]
    corps = {"boutique_id": str(kola), "produit_id": str(produit), "telephone": "07 07 12 34 56",
             "nom": "Awa", "ville": "Cocody", "montant": 12500}  # fmt: skip
    r = proprio.post("/commandes", corps)
    assert r.status_code == 201, r.text
    fiche = proprio.get(f"/commandes/{r.json()['id']}").json()
    assert (fiche["origine"], fiche["statut"], fiche["telephone"], fiche["pays"]) == (
        "manuelle", "nouvelle", TEL, "CI",
    )  # fmt: skip
    assert fiche["historique"][0]["par"] == "humain"
    assert proprio.post("/commandes", {**corps, "telephone": "12"}).status_code == 422
    # un numéro en liste noire passe en « à traiter »
    proprio.post("/liste-noire", {"telephone": TEL})
    r = proprio.post("/commandes", corps)
    assert proprio.get(f"/commandes/{r.json()['id']}").json()["statut"] == "a_traiter"


def test_droits_et_isolation(personne: Any, proprio: Any, donnees: Donnees) -> None:
    kola = donnees.boutique("Kola")
    a = donnees.commande(kola, TEL, "nouvelle")
    media = membre(personne, proprio, "media@kola.ci", "media_buyer", donnees)
    assert media.get("/commandes").json()["total"] == 1  # lit
    assert (
        media.post("/commandes/statut", {"ids": [str(a)], "statut": "confirmee"}).status_code == 403
    )
    assert media.post(f"/commandes/{a}/notes", {"texte": "x"}).status_code == 403
    conf = membre(personne, proprio, "conf@kola.ci", "confirmatrice", donnees)
    assert conf.post("/commandes/statut", {"ids": [str(a)], "statut": "confirmee"}).json() == {
        "modifiees": 1
    }
    autre = personne("autre@shop.ci")
    autre.creer_organisation("Autre")
    assert autre.get("/commandes").json()["total"] == 0
    assert autre.get(f"/commandes/{a}").status_code == 404
    assert autre.post("/commandes/statut", {"ids": [str(a)], "statut": "livree"}).json() == {
        "modifiees": 0
    }
    assert autre.post(f"/commandes/{a}/notes", {"texte": "x"}).status_code == 404
