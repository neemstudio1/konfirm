"""J06 : période à importer et lecture des commandes passées."""

import asyncio
from datetime import UTC, date, datetime

from faux_shopify import FauxShopify, commande_passee
from konfirm_integrations.shopify.historique import lire_page, numero
from konfirm_integrations.shopify.imports import Periode, periode_a_importer

AUJ = date(2026, 12, 26)
VEILLE = date(2026, 12, 25)
BASE = ("read_orders", "read_products")
TOUT = (*BASE, "read_all_orders")


def test_periode_premiere_connexion() -> None:
    assert periode_a_importer(AUJ, BASE, VEILLE, None, False) == Periode(date(2026, 10, 27), VEILLE)
    assert periode_a_importer(AUJ, TOUT, VEILLE, None, False) == Periode(date(2025, 12, 26), VEILLE)


def test_periode_complement_apres_read_all_orders() -> None:
    assert periode_a_importer(AUJ, TOUT, VEILLE, date(2026, 10, 27), False) == Periode(
        date(2025, 12, 26), date(2026, 10, 26)
    )
    # déjà tout importé, ou toujours sans l'autorisation : rien
    assert periode_a_importer(AUJ, TOUT, VEILLE, date(2025, 12, 26), False) is None
    assert periode_a_importer(AUJ, BASE, VEILLE, date(2026, 10, 27), False) is None


def test_periode_relance_complete() -> None:
    assert periode_a_importer(AUJ, BASE, VEILLE, date(2026, 10, 27), True) == Periode(
        date(2026, 10, 27), VEILLE
    )


def test_numero_depuis_gid() -> None:
    assert numero("gid://shopify/Product/123") == "123"
    assert numero(None) is None and numero("") is None


def test_lecture_d_une_page_sans_donnee_personnelle() -> None:
    faux = FauxShopify()
    faux.commandes = [commande_passee(1, "2026-12-20T10:00:00Z", pays="sn", test=True)]

    async def lire() -> object:
        async with faux.client() as http:
            return await lire_page(
                http,
                "kola.myshopify.com",
                "shpat_x",
                datetime(2026, 12, 1, tzinfo=UTC),
                datetime(2026, 12, 26, tzinfo=UTC),
                None,
            )

    page = asyncio.run(lire())
    assert page.suivant is None  # type: ignore[attr-defined]
    commande = page.commandes[0]  # type: ignore[attr-defined]
    assert (commande.shopify_id, commande.pays, commande.test) == ("1", "SN", True)
    assert commande.lignes[0].produit_shopify == "9100000001"
