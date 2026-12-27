"""J06 : import de l'historique Shopify, agrégé en historique_commandes_jour.

Fiche : un import interrompu reprend où il s'était arrêté ; relancé deux fois, il ne crée pas de
doublon ; sans read_all_orders, il s'arrête à 60 jours sans erreur ; après l'ajout de
read_all_orders, il complète les mois manquants sans doublon ; jeton expiré en plein import →
renouvelé et l'import continue.
"""

import asyncio
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

import psycopg
import pytest
from aide_bd import creer_compte, creer_organisation
from faux_shopify import CLE, SECRET, FauxShopify, commande_passee
from konfirm_db.migrer import migrer
from konfirm_integrations.chiffrement import Coffre
from konfirm_integrations.shopify.imports import planifier
from konfirm_integrations.shopify.jetons import enregistrer_jetons
from konfirm_integrations.shopify.oauth import Appli, Jetons
from konfirm_workers.historique import importer
from psycopg.rows import dict_row

COFFRE = Coffre(CLE)
APPLI = Appli("id-client", SECRET)
MAINTENANT = datetime.now(UTC)
AUJOURD_HUI = MAINTENANT.date()  # organisation à Abidjan : UTC


def il_y_a(jours: int, heure: int = 10) -> str:
    d = AUJOURD_HUI - timedelta(days=jours)
    return f"{d.isoformat()}T{heure:02d}:00:00Z"


class Base:
    def __init__(self, url: str, boutique: UUID) -> None:
        self.url, self.boutique = url, boutique
        self.faux = FauxShopify()
        self.attentes: list[float] = []

    def lignes(self, requete: str, *params: Any) -> list[dict[str, Any]]:
        with psycopg.connect(self.url, row_factory=dict_row) as cx:
            return cx.execute(requete, params).fetchall()  # type: ignore[arg-type]

    def executer(self, requete: str, *params: Any) -> None:
        with psycopg.connect(self.url, autocommit=True) as cx:
            cx.execute(requete, params)  # type: ignore[arg-type]

    def jetons(self, expire_dans: timedelta, autorisations: tuple[str, ...]) -> None:
        async def poser() -> None:
            async with await psycopg.AsyncConnection.connect(self.url) as cx:
                await enregistrer_jetons(
                    cx,
                    COFFRE,
                    self.boutique,
                    Jetons(
                        "shpat_ancien",
                        datetime.now(UTC) + expire_dans,
                        "shprt_ancien",
                        datetime.now(UTC) + timedelta(days=90),
                        autorisations,
                    ),
                )
                await cx.commit()

        asyncio.run(poser())

    def planifier(self, relance: bool = False) -> UUID | None:
        async def deroule() -> UUID | None:
            async with await psycopg.AsyncConnection.connect(self.url) as cx:
                ident = await planifier(cx, self.boutique, relance=relance)
                await cx.commit()
                return ident

        return asyncio.run(deroule())

    def importer(self, import_id: UUID | None) -> str:
        assert import_id is not None

        async def dormir(secondes: float) -> None:
            self.attentes.append(secondes)

        async def deroule() -> str:
            async with (
                await psycopg.AsyncConnection.connect(self.url, row_factory=dict_row) as cx,
                self.faux.client() as http,
            ):
                return await importer(cx, http, APPLI, COFFRE, import_id, dormir=dormir)

        return asyncio.run(deroule())

    def historique(self) -> dict[tuple[str, date, str], int]:
        return {
            (r["produit_shopify"], r["jour"], r["pays"]): r["commandes"]
            for r in self.lignes(
                "select p.produit_shopify, h.jour, h.pays, h.commandes"
                " from historique_commandes_jour h join produits p on p.id = h.produit_id"
            )
        }

    def total(self) -> int:
        return sum(self.historique().values())


@pytest.fixture
def base(url_bd: str) -> Base:
    migrer(url_bd)
    with psycopg.connect(url_bd, autocommit=True, row_factory=dict_row) as cx:
        uid = creer_compte(cx, "a@kola.ci")
        org = creer_organisation(cx, uid, "a@kola.ci")
        ligne = cx.execute(
            "insert into boutiques (organisation_id, nom, domaine_shopify, etat, connectee_le)"
            " values (%s, 'Kola', 'kola.myshopify.com', 'connectee', now()) returning id",
            (org,),
        ).fetchone()
    assert ligne is not None
    b = Base(url_bd, ligne["id"])
    b.jetons(timedelta(minutes=50), ("read_orders", "read_products"))
    return b


def remplir(base: Base, nombre: int, depuis_jours: int = 1) -> None:
    """`nombre` commandes réparties sur les jours précédant la connexion."""
    base.faux.commandes = [
        commande_passee(1000 + i, il_y_a(depuis_jours + i % 30)) for i in range(nombre)
    ]


def test_import_complet_agrege_par_produit_jour_et_pays(base: Base) -> None:
    base.faux.commandes = [
        commande_passee(1, il_y_a(2)),
        commande_passee(2, il_y_a(2, heure=23)),
        commande_passee(3, il_y_a(2), pays="SN"),
        commande_passee(4, il_y_a(3), pays=None),
        commande_passee(5, il_y_a(3), produit=9_200_000_002),
        commande_passee(6, il_y_a(3), test=True),  # commande de test Shopify
        commande_passee(7, il_y_a(4), produit=None),  # sans produit : non attribuable
        commande_passee(8, il_y_a(0)),  # jour de la connexion : arrive par webhook
    ]
    base.executer(
        "insert into produits (boutique_id, produit_shopify, nom, phase, a_completer)"
        " values (%s, '9300000003', 'En test', 'test', true)",
        base.boutique,
    )
    base.faux.commandes.append(commande_passee(9, il_y_a(3), produit=9_300_000_003))
    import_id = base.planifier()
    assert base.importer(import_id) == "fini"
    j2, j3 = AUJOURD_HUI - timedelta(days=2), AUJOURD_HUI - timedelta(days=3)
    assert base.historique() == {
        ("9100000001", j2, "CI"): 2,
        ("9100000001", j2, "SN"): 1,
        ("9100000001", j3, "XX"): 1,
        ("9200000002", j3, "CI"): 1,
    }
    imp = base.lignes("select * from imports_shopify")[0]
    assert imp["etat"] == "fini" and imp["curseur"] is None
    assert imp["au"] == AUJOURD_HUI - timedelta(days=1)
    assert imp["du"] == AUJOURD_HUI - timedelta(days=60)
    assert (imp["lignes"], imp["total"]) == (8, 8)
    # Produit inconnu : créé « à compléter », comme pour un webhook.
    nouveau = base.lignes("select * from produits where produit_shopify = '9200000002'")[0]
    assert nouveau["a_completer"] and nouveau["phase"] == "catalogue"
    assert nouveau["prix_vente"] == 12500


def test_interrompu_il_reprend_ou_il_s_etait_arrete(base: Base) -> None:
    remplir(base, 120)
    base.faux.panne_a_la_page = 1  # la 2e page échoue
    import_id = base.planifier()
    assert base.importer(import_id) == "erreur"
    imp = base.lignes("select * from imports_shopify")[0]
    assert (imp["etat"], imp["curseur"], imp["lignes"]) == ("erreur", "50", 50)
    assert base.total() == 50
    assert "500" in imp["erreur"]
    # « Relancer » : le même import repart de son curseur.
    assert base.planifier(relance=True) == import_id
    assert base.importer(import_id) == "fini"
    assert base.total() == 120
    assert base.lignes("select lignes, etat::text from imports_shopify")[0] == {
        "lignes": 120,
        "etat": "fini",
    }


def test_relance_deux_fois_sans_doublon(base: Base) -> None:
    remplir(base, 75)
    assert base.importer(base.planifier()) == "fini"
    premier = base.historique()
    assert sum(premier.values()) == 75
    assert base.importer(base.planifier(relance=True)) == "fini"
    assert base.historique() == premier
    # une tâche rejouée sur un import fini ne fait rien
    ident = base.lignes("select id from imports_shopify order by cree_le")[0]["id"]
    assert base.importer(ident) == "rien_a_faire"
    assert base.historique() == premier


def test_sans_read_all_orders_60_jours_sans_erreur(base: Base) -> None:
    base.faux.commandes = [
        commande_passee(1, il_y_a(200)),
        commande_passee(2, il_y_a(61)),
        commande_passee(3, il_y_a(59)),
        commande_passee(4, il_y_a(5)),
    ]
    assert base.importer(base.planifier()) == "fini"
    assert base.total() == 2
    imp = base.lignes("select * from imports_shopify")[0]
    assert imp["etat"] == "fini" and imp["erreur"] is None


def test_apres_read_all_orders_les_mois_manquants_sans_doublon(base: Base) -> None:
    base.faux.commandes = [
        commande_passee(1, il_y_a(300)),
        commande_passee(2, il_y_a(100)),
        commande_passee(3, il_y_a(59)),
        commande_passee(4, il_y_a(5)),
    ]
    assert base.importer(base.planifier()) == "fini"
    assert base.total() == 2
    # Shopify accorde read_all_orders ; le marchand reconnecte : seul l'écart est importé.
    base.jetons(timedelta(minutes=50), ("read_orders", "read_products", "read_all_orders"))
    complement = base.planifier()
    assert complement is not None
    imp = base.lignes("select du, au from imports_shopify where id = %s", complement)[0]
    assert imp["du"] == AUJOURD_HUI - timedelta(days=365)
    assert imp["au"] == AUJOURD_HUI - timedelta(days=61)
    assert base.importer(complement) == "fini"
    assert base.total() == 4
    # rien de plus à compléter ensuite
    assert base.planifier() is None


def test_jeton_expire_en_plein_import_renouvele(base: Base) -> None:
    remplir(base, 120)

    def expirer(page: int) -> None:
        if page == 1:
            base.executer(
                "update boutiques set jeton_expire_le = now() where id = %s", base.boutique
            )

    base.faux.apres_page = expirer
    assert base.importer(base.planifier()) == "fini"
    assert base.faux.rafraichissements == 1
    lectures = base.faux.jetons_vus
    assert lectures[0] == "shpat_ancien" and lectures[-1] == "shpat_acces_101"
    assert base.total() == 120


def test_limite_de_debit_attend_puis_reprend(base: Base) -> None:
    remplir(base, 60)
    base.faux.ralentir = 2
    assert base.importer(base.planifier()) == "fini"
    assert base.attentes == [2.0, 2.0]
    assert base.total() == 60


def test_boutique_a_reconnecter_import_en_erreur(base: Base) -> None:
    remplir(base, 10)
    base.executer("update boutiques set jeton_expire_le = now() where id = %s", base.boutique)
    base.faux.refuser_rafraichissement = True
    assert base.importer(base.planifier()) == "erreur"
    assert base.lignes("select erreur from imports_shopify")[0]["erreur"] == (
        "Boutique à reconnecter"
    )
    assert base.lignes("select etat from boutiques")[0]["etat"] == "a_reconnecter"
