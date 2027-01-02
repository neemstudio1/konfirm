from decimal import Decimal

import pytest
from faux_shopify import commande_shopify
from konfirm_integrations.shopify.commandes import CommandeIllisible, lire_commande
from konfirm_integrations.telephone import masquer, normaliser


def test_lecture_d_une_commande() -> None:
    lue = lire_commande(commande_shopify())
    assert lue.shopify_id == "5500000001"
    assert lue.numero == "#1001"
    assert lue.total == Decimal("25000.00")
    assert lue.devise == "XOF"
    assert lue.telephones == ("07 07 12 34 56",)
    assert (lue.nom_client, lue.ville, lue.pays_adresse) == ("Awa Koné", "Abidjan", "CI")
    assert (lue.utm_source, lue.utm_campaign) == ("facebook", "noel")
    assert len(lue.lignes) == 1
    assert lue.lignes[0].produit_shopify == "9100000001"
    assert lue.lignes[0].unites == 2
    assert not lue.annulee


def test_ligne_retiree_ignoree_et_commande_annulee() -> None:
    lignes = commande_shopify()["line_items"] + [
        {
            "product_id": 9_100_000_002,
            "title": "Retiré",
            "quantity": 1,
            "current_quantity": 0,
            "price": "1",
        }
    ]
    lue = lire_commande(commande_shopify(line_items=lignes, cancelled_at="2026-12-24T12:00:00Z"))
    assert len(lue.lignes) == 1
    assert lue.annulee


def test_corps_qui_n_est_pas_une_commande() -> None:
    with pytest.raises(CommandeIllisible):
        lire_commande({"bonjour": 1})


def test_telephone_e164() -> None:
    assert normaliser("+225 07 07 12 34 56") == "+2250707123456"
    assert normaliser("00221 77 123 45 67") == "+221771234567"
    # sans indicatif : lu dans les pays donnés, dans l'ordre
    assert normaliser("07 07 12 34 56", ["CI"]) == "+2250707123456"
    assert normaliser("77 123 45 67", ["CI", "SN"]) == "+221771234567"
    assert normaliser("07 07 12 34 56", []) is None
    # l'indicatif sans le « + » : on l'ajoute nous-mêmes
    assert normaliser("2250707123456", ["CI"]) == "+2250707123456"
    assert normaliser("229 01 57 00 00 31", ["CI"]) == "+2290157000031"
    assert normaliser("221771234567") == "+221771234567"
    for faux in (None, "", "123", "abc", "+225 12"):
        assert normaliser(faux, ["CI"]) is None


def test_telephone_masque() -> None:
    masque = masquer("+2250707123456")
    assert masque == "+22507••••56"
    assert "0707123456" not in masque
