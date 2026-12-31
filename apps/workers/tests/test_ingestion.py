"""J05 : worker « ingestion » — d'un webhook Shopify à une commande, sans doublon."""

import asyncio
import importlib
from typing import Any

import psycopg
import pytest
from aide_bd import creer_compte, creer_organisation
from faux_shopify import commande_shopify
from konfirm_api.config import lire_config
from konfirm_db.migrer import migrer
from konfirm_workers.ingestion import ingerer
from psycopg.rows import dict_row


class Base:
    def __init__(self, url: str, boutique: Any, org: Any) -> None:
        self.url, self.boutique, self.org = url, boutique, org

    def lignes(self, requete: str, *params: Any) -> list[dict[str, Any]]:
        with psycopg.connect(self.url, row_factory=dict_row) as cx:
            return cx.execute(requete, params).fetchall()  # type: ignore[arg-type]

    def executer(self, requete: str, *params: Any) -> None:
        with psycopg.connect(self.url, autocommit=True) as cx:
            cx.execute(requete, params)  # type: ignore[arg-type]

    def ingerer(
        self, corps: dict[str, Any], sujet: str = "orders/create", webhook: int | None = None
    ) -> str:
        async def deroule() -> str:
            async with await psycopg.AsyncConnection.connect(self.url, row_factory=dict_row) as cx:
                return await ingerer(cx, self.boutique, webhook, sujet, corps)

        return asyncio.run(deroule())

    def marches(self, *codes: str) -> None:
        for code in codes:
            self.executer(
                "insert into marches (organisation_id, code, nom, fuseau, indicatif, devise,"
                " taux_vers_xof) select %s, code, nom, fuseau, indicatif, devise, %s"
                " from technique.marches_reference"
                " where code = %s on conflict do nothing",
                self.org,
                61.5 if code == "MA" else 1,
                code,
            )
            self.executer(
                "insert into boutique_marches (boutique_id, marche_id)"
                " select %s, id from marches where organisation_id = %s and code = %s",
                self.boutique,
                self.org,
                code,
            )


@pytest.fixture
def base(url_bd: str) -> Base:
    migrer(url_bd)
    with psycopg.connect(url_bd, autocommit=True, row_factory=dict_row) as cx:
        uid = creer_compte(cx, "a@kola.ci")
        org = creer_organisation(cx, uid, "a@kola.ci")
        ligne = cx.execute(
            "insert into boutiques (organisation_id, nom, domaine_shopify, etat)"
            " values (%s, 'Kola', 'kola.myshopify.com', 'connectee') returning id",
            (org,),
        ).fetchone()
    assert ligne is not None
    b = Base(url_bd, ligne["id"], org)
    b.marches("CI")
    return b


def test_commande_creee_avec_client_produit_et_lignes(base: Base) -> None:
    assert base.ingerer(commande_shopify()) == "creee"
    commande = base.lignes("select * from commandes")[0]
    assert commande["numero"] == "#1001" and commande["statut"] == "nouvelle"
    assert commande["montant"] == 25000 and commande["unites"] == 2
    assert commande["devise"] is None and commande["montant_local"] is None
    assert (commande["ville"], commande["utm_source"], commande["utm_campaign"]) == (
        "Abidjan",
        "facebook",
        "noel",
    )
    client = base.lignes("select * from clients")[0]
    assert client["telephone"] == "+2250707123456" and client["nom"] == "Awa Koné"
    assert client["villes"] == ["Abidjan"]
    lignes = base.lignes("select * from lignes_commande")
    assert [(li["unites"], li["prix_unitaire"]) for li in lignes] == [(2, 12500)]


def test_meme_commande_deux_fois_une_seule(base: Base) -> None:
    base.ingerer(commande_shopify())
    assert base.ingerer(commande_shopify()) == "deja_a_jour"
    base.ingerer(commande_shopify(updated_at="2026-12-24T11:00:00+00:00"), "orders/updated")
    assert len(base.lignes("select id from commandes")) == 1
    assert len(base.lignes("select id from clients")) == 1
    assert len(base.lignes("select id from lignes_commande")) == 1


def test_produit_inconnu_file_produits_sans_fiche(base: Base) -> None:
    base.ingerer(commande_shopify())
    produit = base.lignes("select * from produits")[0]
    assert produit["a_completer"] and produit["produit_shopify"] == "9100000001"
    assert produit["nom"] == "Crème éclaircissante" and produit["prix_vente"] == 12500
    assert produit["phase"] == "catalogue"
    # une deuxième commande du même produit ne crée pas de deuxième fiche
    base.ingerer(commande_shopify(id=5_500_000_002, name="#1002"))
    assert len(base.lignes("select id from produits")) == 1


def test_produit_connu_reconnu(base: Base) -> None:
    base.executer(
        "insert into produits (boutique_id, produit_shopify, nom, niche_id, prix_achat, phase)"
        " values (%s, '9100000001', 'Crème', 3, 4000, 'test')",
        base.boutique,
    )
    base.ingerer(commande_shopify())
    assert len(base.lignes("select id from produits")) == 1
    commande = base.lignes("select en_test from commandes")[0]
    assert commande["en_test"]  # produit en test : commande exclue des taux


def test_numero_mal_forme_commande_creee_et_marquee(base: Base) -> None:
    adresse = {**commande_shopify()["shipping_address"], "phone": "12"}
    assert base.ingerer(commande_shopify(shipping_address=adresse)) == "creee"
    commande = base.lignes("select statut::text as statut, motif from commandes")[0]
    assert commande == {"statut": "a_traiter", "motif": "numero_invalide"}
    assert base.lignes("select telephone from clients") == [{"telephone": None}]
    # Le marchand corrige le numéro sur Shopify : la commande repart en « nouvelle ».
    base.ingerer(commande_shopify(updated_at="2026-12-24T12:00:00+00:00"), "orders/updated")
    commande = base.lignes("select statut::text as statut, motif from commandes")[0]
    assert commande == {"statut": "nouvelle", "motif": None}


def test_ordre_des_pays_pour_lire_le_numero(base: Base) -> None:
    base.marches("SN")
    # Numéro sénégalais sans indicatif, adresse au Sénégal : lu comme sénégalais.
    adresse = {
        **commande_shopify()["shipping_address"],
        "phone": "77 123 45 67",
        "country_code": "SN",
    }
    base.ingerer(commande_shopify(shipping_address=adresse))
    assert base.lignes("select telephone from clients") == [{"telephone": "+221771234567"}]
    # Avec son indicatif, le numéro est lu tel quel, quelle que soit l'adresse.
    adresse = {**adresse, "phone": "+225 07 07 12 34 56", "country_code": "SN"}
    base.ingerer(commande_shopify(id=2, shipping_address=adresse))
    assert {c["telephone"] for c in base.lignes("select telephone from clients")} == {
        "+221771234567",
        "+2250707123456",
    }


def test_annulee_sur_shopify(base: Base) -> None:
    base.ingerer(commande_shopify())
    bilan = base.ingerer(
        commande_shopify(
            updated_at="2026-12-24T13:00:00+00:00", cancelled_at="2026-12-24T13:00:00+00:00"
        ),
        "orders/cancelled",
    )
    assert bilan == "annulee"
    commande = base.lignes("select statut::text as statut, motif from commandes")[0]
    assert commande == {"statut": "annulee", "motif": "annulee_sur_shopify"}


def test_commande_livree_ne_redevient_pas_annulee(base: Base) -> None:
    base.ingerer(commande_shopify())
    base.executer("update commandes set statut = 'livree', livree_le = now()")
    base.ingerer(
        commande_shopify(
            updated_at="2026-12-25T13:00:00+00:00", cancelled_at="2026-12-25T13:00:00+00:00"
        ),
        "orders/cancelled",
    )
    assert base.lignes("select statut::text as statut from commandes") == [{"statut": "livree"}]


def test_webhook_en_retard_n_ecrase_pas(base: Base) -> None:
    base.ingerer(
        commande_shopify(
            updated_at="2026-12-24T15:00:00+00:00", total_price="30000", current_total_price="30000"
        )
    )
    assert (
        base.ingerer(commande_shopify(updated_at="2026-12-24T14:00:00+00:00"), "orders/updated")
        == "deja_a_jour"
    )
    assert base.lignes("select montant from commandes") == [{"montant": 30000}]


def test_autre_devise_au_taux_du_marche(base: Base) -> None:
    base.marches("MA")
    base.ingerer(
        commande_shopify(currency="MAD", total_price="250.00", current_total_price="250.00")
    )
    commande = base.lignes("select montant, montant_local, devise, taux from commandes")[0]
    assert (commande["montant"], commande["montant_local"], commande["devise"]) == (
        15375,
        250,
        "MAD",
    )


def test_journal_sans_numero_complet(base: Base, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level("INFO"):
        base.ingerer(commande_shopify())
    assert "0707123456" not in caplog.text
    assert "+22507••••56" in caplog.text


def test_de_bout_en_bout_par_la_file(base: Base, monkeypatch: pytest.MonkeyPatch) -> None:
    """La tâche déposée par l'API est exécutée par le worker et marque le webhook traité."""
    base.executer(
        "insert into webhooks_recus (boutique_id, webhook_id, sujet)"
        " values (%s, 'w1', 'orders/create')",
        base.boutique,
    )
    webhook = base.lignes("select id from webhooks_recus")[0]["id"]
    monkeypatch.setenv("DATABASE_URL", base.url)
    lire_config.cache_clear()
    module = importlib.reload(importlib.import_module("konfirm_workers.app"))

    async def derouler() -> None:
        async with module.app.open_async():
            await module.ingerer_commande.defer_async(
                webhook=webhook,
                boutique_id=str(base.boutique),
                sujet="orders/create",
                commande=commande_shopify(),
            )
            await module.app.run_worker_async(wait=False, install_signal_handlers=False)

    asyncio.run(derouler())
    lire_config.cache_clear()
    # seulement la tâche d'ingestion (les tâches périodiques d'envoi tournent aussi, J09)
    requete = (
        "select status::text as s from taches.procrastinate_jobs"
        " where task_name = 'ingerer_commande'"
    )
    assert base.lignes(requete) == [{"s": "succeeded"}]
    assert len(base.lignes("select id from commandes")) == 1
    assert base.lignes("select traite_le is not null as fait from webhooks_recus") == [
        {"fait": True}
    ]


# --- J06 : liste noire ------------------------------------------------------------------------


def test_numero_en_liste_noire_commande_suspecte_sans_message(base: Base) -> None:
    from konfirm_workers.envoi import peut_ecrire_automatiquement

    base.executer(
        "insert into liste_noire (organisation_id, telephone) values (%s, '+2250707123456')",
        base.org,
    )
    assert base.ingerer(commande_shopify()) == "creee"
    commande = base.lignes("select id, statut::text, motif from commandes")[0]
    assert (commande["statut"], commande["motif"]) == ("a_traiter", "liste_noire")

    async def peut(ident: Any) -> bool:
        async with await psycopg.AsyncConnection.connect(base.url, row_factory=dict_row) as cx:
            return await peut_ecrire_automatiquement(cx, ident)

    assert asyncio.run(peut(commande["id"])) is False
    # retiré de la liste noire : les messages automatiques redeviennent possibles
    base.executer("delete from liste_noire")
    assert asyncio.run(peut(commande["id"])) is True


def test_liste_noire_partagee_entre_boutiques(base: Base) -> None:
    """Bloqué depuis une boutique, le numéro l'est pour toute l'organisation."""
    base.executer(
        "insert into liste_noire (organisation_id, telephone) values (%s, '+2250707123456')",
        base.org,
    )
    autre = base.lignes(
        "insert into boutiques (organisation_id, nom, domaine_shopify, etat)"
        " values (%s, 'Deux', 'deux.myshopify.com', 'connectee') returning id",
        base.org,
    )[0]["id"]
    base.executer(
        "insert into boutique_marches (boutique_id, marche_id)"
        " select %s, id from marches where organisation_id = %s and code = 'CI'",
        autre,
        base.org,
    )
    deuxieme = Base(base.url, autre, base.org)
    assert deuxieme.ingerer(commande_shopify(id=7_700_000_001)) == "creee"
    assert base.lignes("select motif from commandes") == [{"motif": "liste_noire"}]
