import asyncio
import logging
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
import pytest
from aide_bd import creer_compte, creer_organisation
from faux_shopify import CLE, SECRET, FauxShopify
from konfirm_db.migrer import migrer
from konfirm_integrations.chiffrement import Coffre
from konfirm_integrations.shopify import admin
from konfirm_integrations.shopify.jetons import (
    BoutiqueAReconnecter,
    enregistrer_jetons,
    jeton_valide,
)
from konfirm_integrations.shopify.oauth import (
    Appli,
    Jetons,
    adresse_autorisation,
    autorisations_manquantes,
    echanger_code,
)
from psycopg.rows import dict_row

APPLI = Appli("id-client", SECRET)
COFFRE = Coffre(CLE)
DOMAINE = "kola.myshopify.com"


def test_adresse_d_autorisation() -> None:
    adresse = adresse_autorisation(APPLI, DOMAINE, "https://api.test/shopify/retour", "s.t")
    assert adresse.startswith(f"https://{DOMAINE}/admin/oauth/authorize?")
    assert "client_id=id-client" in adresse
    assert "scope=read_orders%2Cread_products" in adresse
    assert "redirect_uri=https%3A%2F%2Fapi.test%2Fshopify%2Fretour" in adresse
    assert SECRET not in adresse


def test_autorisations_incompletes() -> None:
    assert autorisations_manquantes(APPLI, ("read_orders",)) == ["read_products"]
    assert autorisations_manquantes(APPLI, ("write_orders", "read_products")) == []


def test_echange_du_code_jeton_qui_expire() -> None:
    faux = FauxShopify()

    async def deroule() -> Jetons:
        async with faux.client() as http:
            return await echanger_code(http, APPLI, DOMAINE, "code-ok")

    jetons = asyncio.run(deroule())
    assert jetons.acces == "shpat_acces_1"
    assert jetons.rafraichissement == "shprt_rafraichi_1"
    assert timedelta(minutes=59) < jetons.expire_le - datetime.now(UTC) <= timedelta(hours=1)
    assert jetons.autorisations == ("read_orders", "read_products")


def test_connexion_relancee_pas_de_webhook_en_double() -> None:
    faux = FauxShopify()

    async def deroule(adresse: str) -> admin.Bilan:
        async with faux.client() as http:
            return await admin.installer_webhooks(http, DOMAINE, "shpat_x", adresse)

    premier = asyncio.run(deroule("https://tunnel-1.test/webhooks/shopify"))
    assert set(premier.crees) == set(admin.SUJETS)
    second = asyncio.run(deroule("https://tunnel-1.test/webhooks/shopify"))
    assert second.crees == () and set(second.deja_la) == set(admin.SUJETS)
    assert len(faux.abonnements) == 4
    # Le tunnel a changé : les abonnements sont déplacés, pas doublés.
    troisieme = asyncio.run(deroule("https://tunnel-2.test/webhooks/shopify"))
    assert set(troisieme.deplaces) == set(admin.SUJETS)
    assert len(faux.abonnements) == 4
    assert {a["uri"] for a in faux.abonnements.values()} == {
        "https://tunnel-2.test/webhooks/shopify"
    }


# --- Renouvellement du jeton (vraie base) -------------------------------------------------


@pytest.fixture
def boutique(url_bd: str) -> Any:
    migrer(url_bd)
    with psycopg.connect(url_bd, autocommit=True, row_factory=dict_row) as cx:
        uid = creer_compte(cx, "a@test.ci")
        org = creer_organisation(cx, uid, "a@test.ci")
        ligne = cx.execute(
            "insert into boutiques (organisation_id, nom, domaine_shopify, etat)"
            " values (%s, 'Kola', %s, 'connectee') returning id",
            (org, DOMAINE),
        ).fetchone()
    assert ligne is not None
    return url_bd, ligne["id"]


async def _poser(url: str, boutique_id: Any, expire_dans: timedelta) -> None:
    maintenant = datetime.now(UTC)
    jetons = Jetons(
        "shpat_ancien",
        maintenant + expire_dans,
        "shprt_ancien",
        maintenant + timedelta(days=90),
        ("read_orders", "read_products"),
    )
    async with await psycopg.AsyncConnection.connect(url) as cx:
        await enregistrer_jetons(cx, COFFRE, boutique_id, jetons)
        await cx.commit()


async def _jeton(url: str, boutique_id: Any, faux: FauxShopify) -> tuple[str, str]:
    async with await psycopg.AsyncConnection.connect(url) as cx, faux.client() as http:
        try:
            return await jeton_valide(cx, http, APPLI, COFFRE, boutique_id)
        finally:
            await cx.commit()


def test_jeton_encore_valide_pas_de_rafraichissement(boutique: Any) -> None:
    url, ident = boutique
    asyncio.run(_poser(url, ident, timedelta(minutes=30)))
    faux = FauxShopify()
    assert asyncio.run(_jeton(url, ident, faux)) == (DOMAINE, "shpat_ancien")
    assert faux.rafraichissements == 0


def test_jeton_expire_renouvele_avant_l_appel(boutique: Any) -> None:
    url, ident = boutique
    asyncio.run(_poser(url, ident, timedelta(minutes=4)))  # moins de 5 min
    faux = FauxShopify()
    assert asyncio.run(_jeton(url, ident, faux)) == (DOMAINE, "shpat_acces_101")
    assert faux.rafraichissements == 1
    with psycopg.connect(url, row_factory=dict_row) as cx:
        ligne = cx.execute("select * from boutiques where id = %s", (ident,)).fetchone()
    assert ligne is not None
    assert "shpat" not in ligne["jeton_acces_chiffre"]
    assert COFFRE.dechiffrer(ligne["jeton_rafraichissement_chiffre"]) == "shprt_rafraichi_101"
    assert ligne["jeton_expire_le"] - datetime.now(UTC) > timedelta(minutes=55)


def test_rafraichissement_refuse_boutique_a_reconnecter(
    boutique: Any, caplog: pytest.LogCaptureFixture
) -> None:
    url, ident = boutique
    asyncio.run(_poser(url, ident, timedelta(minutes=-10)))
    faux = FauxShopify()
    faux.refuser_rafraichissement = True
    with caplog.at_level(logging.ERROR), pytest.raises(BoutiqueAReconnecter):
        asyncio.run(_jeton(url, ident, faux))
    with psycopg.connect(url, row_factory=dict_row) as cx:
        etat = cx.execute("select etat from boutiques where id = %s", (ident,)).fetchone()
    assert etat == {"etat": "a_reconnecter"}
    assert "à reconnecter" in caplog.text  # l'alerte
    assert "shprt" not in caplog.text and "shpat" not in caplog.text
