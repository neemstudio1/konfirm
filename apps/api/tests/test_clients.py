"""J06 : écran Clients (score calculé, historique par numéro) et liste noire partagée."""

from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

TEL = "+2250707123456"


class Donnees:
    def __init__(self, api: TestClient, org: str) -> None:
        self.url: str = api.url_bd  # type: ignore[attr-defined]
        self.org = org
        self.n = 0

    def un(self, requete: str, *params: Any) -> Any:
        with psycopg.connect(self.url, autocommit=True, row_factory=dict_row) as cx:
            ligne = cx.execute(requete, params).fetchone()  # type: ignore[arg-type]
            return ligne["id"] if ligne else None

    def boutique(self, nom: str) -> Any:
        b = self.un(
            "insert into boutiques (organisation_id, nom, domaine_shopify) values (%s, %s, %s)"
            " returning id",
            self.org,
            nom,
            f"{nom.lower()}.myshopify.com",
        )
        produit = self.un(
            "insert into produits (boutique_id, nom, niche_id, prix_achat) values (%s, 'Crème',"
            " 3, 2000) returning id",
            b,
        )
        return b, produit

    def commande(
        self,
        boutique: Any,
        telephone: str | None,
        statut: str,
        motif: str | None = None,
        en_test: bool = False,
    ) -> Any:
        b, produit = boutique
        if telephone is None:
            client = self.un("insert into clients (boutique_id) values (%s) returning id", b)
        else:
            client = self.un(
                "insert into clients (boutique_id, telephone, nom) values (%s, %s, 'Awa Koné')"
                " on conflict (boutique_id, telephone) do update set nom = clients.nom"
                " returning id",
                b,
                telephone,
            )
        self.n += 1
        return self.un(
            "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant,"
            " recue_le, statut, motif, en_test) values (%s, %s, %s, %s, 15000, now(), %s, %s, %s)"
            " returning id",
            b,
            str(self.n),
            produit,
            client,
            statut,
            motif,
            en_test,
        )


@pytest.fixture
def proprio(personne: Any) -> Any:
    p = personne("proprio@kola.ci")
    p.creer_organisation("Kola")
    return p


@pytest.fixture
def donnees(api: TestClient, proprio: Any) -> Donnees:
    return Donnees(api, proprio.organisation)


def membre(personne: Any, proprio: Any, email: str, role: str, d: Donnees) -> Any:
    m = personne(email)
    d.un(
        "insert into membres (organisation_id, utilisateur_id, role) values (%s, %s, %s)"
        " returning id",
        proprio.organisation,
        m.uid,
        role,
    )
    m.organisation = proprio.organisation
    return m


def test_un_client_par_numero_toutes_boutiques_et_son_score(proprio: Any, donnees: Donnees) -> None:
    kola, deux = donnees.boutique("Kola"), donnees.boutique("Deux")
    donnees.commande(kola, TEL, "livree")
    donnees.commande(kola, TEL, "livree")
    donnees.commande(deux, TEL, "refusee")
    donnees.commande(deux, TEL, "nouvelle")  # en cours : ne change pas le score
    donnees.commande(kola, "+2250707999999", "annulee", "pas_commande")
    donnees.commande(kola, None, "a_traiter", "numero_invalide")
    clients = proprio.get("/clients").json()
    assert len(clients) == 3
    awa = next(c for c in clients if c["telephone"] == TEL)
    assert sorted(awa["boutiques"]) == ["Deux", "Kola"]
    assert (awa["commandes"], awa["livrees"], awa["refusees"]) == (4, 2, 1)
    assert awa["encaisse"] == 30000
    assert awa["score"] == 67 and awa["segments"] == ["a_surveiller"]
    faux = next(c for c in clients if c["telephone"] == "+2250707999999")
    assert faux["score"] == 0 and faux["pas_commande"] == 1
    invalide = next(c for c in clients if c["telephone"] is None)
    assert invalide["score"] is None
    # recherche par chiffres du numéro, et fiche avec tout l'historique
    assert [c["telephone"] for c in proprio.get("/clients?recherche=07 12 34").json()] == [TEL]
    fiche = proprio.get(f"/clients/{TEL}").json()
    assert len(fiche["historique"]) == 4
    assert {h["statut"] for h in fiche["historique"]} == {"livree", "refusee", "nouvelle"}
    assert proprio.get(f"/clients/{invalide['cle']}").json()["commandes"] == 1
    assert proprio.get("/clients/n-importe-quoi").status_code == 404


def test_pays_derniere_commande_et_risque(proprio: Any, donnees: Donnees) -> None:
    kola = donnees.boutique("Kola")
    marche = proprio.post("/config/marches", {"code": "CI"}).json()["id"]
    donnees.un(
        "insert into boutique_marches (boutique_id, marche_id) values (%s, %s)"
        " returning boutique_id as id",
        kola[0],
        marche,
    )
    donnees.commande(kola, TEL, "livree")
    donnees.commande(kola, TEL, "refusee")
    (awa,) = proprio.get("/clients").json()
    assert awa["pays"] == "CI" and awa["risque"] == 50
    assert awa["derniere_numero"] is None and awa["derniere_id"]
    assert [c["telephone"] for c in proprio.get("/clients?pays=CI").json()] == [TEL]
    assert proprio.get("/clients?pays=SN").json() == []
    # Écran Marchés : commandes et taux de confirmation du pays (confirmées ÷ reçues)
    donnees.commande(kola, TEL, "nouvelle")
    (ci,) = proprio.get("/config/marches/activite").json()
    assert (ci["code"], ci["commandes"], ci["confirmees"]) == ("CI", 3, 2)
    assert float(ci["taux_confirmation"]) == 66.7
    # Écran Boutiques : 2 confirmées sur 3, dont 1 livrée
    (b,) = proprio.get("/config/boutiques/activite").json()
    assert (b["commandes"], b["confirmees"], b["livrees"]) == (3, 2, 1)
    assert float(b["taux_livraison"]) == 50.0 and b["derniere"]


def test_liste_noire_partagee_dans_l_organisation(
    proprio: Any, donnees: Donnees, personne: Any
) -> None:
    kola, deux = donnees.boutique("Kola"), donnees.boutique("Deux")
    donnees.commande(kola, TEL, "refusee")
    donnees.commande(deux, TEL, "nouvelle")
    conf = membre(personne, proprio, "c@kola.ci", "confirmatrice", donnees)
    media = membre(personne, proprio, "m@kola.ci", "media_buyer", donnees)

    assert (
        conf.post("/liste-noire", {"telephone": TEL, "motif": "Refus à la porte"}).status_code
        == 201
    )
    assert (
        proprio.post("/liste-noire", {"telephone": TEL, "motif": "Faux numéro"}).status_code == 201
    )
    assert media.post("/liste-noire", {"telephone": TEL}).status_code == 403
    assert proprio.post("/liste-noire", {"telephone": "0707"}).status_code == 422

    clients = proprio.get("/clients?segment=bloque").json()
    assert [c["telephone"] for c in clients] == [TEL]  # une seule fiche, deux boutiques
    fiche = media.get(f"/clients/{TEL}").json()  # le media buyer voit, sans pouvoir bloquer
    assert fiche["en_liste_noire"] and len(fiche["signalements"]) == 2
    with psycopg.connect(donnees.url, row_factory=dict_row) as cx:
        actions = [
            r["action"]
            for r in cx.execute("select action, apres from journal_audit order by cree_le")
        ]
        assert actions[-2:] == ["bloquer_client", "signaler_client"]
        # jamais le numéro complet dans le journal
        assert TEL not in str(cx.execute("select apres from journal_audit").fetchall())

    assert media.delete(f"/liste-noire/{TEL}").status_code == 403
    assert conf.delete(f"/liste-noire/{TEL}").status_code == 200
    assert proprio.delete(f"/liste-noire/{TEL}").status_code == 404
    assert proprio.get(f"/clients/{TEL}").json()["en_liste_noire"] is False


def test_une_autre_organisation_ne_voit_ni_les_clients_ni_la_liste(
    proprio: Any, donnees: Donnees, personne: Any
) -> None:
    donnees.commande(donnees.boutique("Kola"), TEL, "livree")
    proprio.post("/liste-noire", {"telephone": TEL})
    autre = personne("x@autre.ci")
    autre.creer_organisation("Autre")
    assert autre.get("/clients").json() == []
    assert autre.get(f"/clients/{TEL}").status_code == 404
    assert autre.delete(f"/liste-noire/{TEL}").status_code == 404
    livreur = membre(personne, proprio, "l@kola.ci", "livreur", donnees)
    assert livreur.get("/clients").status_code == 403
