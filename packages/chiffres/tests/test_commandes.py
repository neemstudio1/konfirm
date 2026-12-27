from decimal import Decimal

import pytest
from konfirm_chiffres.commandes import STATUTS_CONFIRMES, taux_confirmation, taux_livraison


def test_taux_de_confirmation() -> None:
    assert taux_confirmation(3, 2) == Decimal("66.7")
    assert taux_confirmation(8, 6) == Decimal("75.0")
    assert taux_confirmation(0, 0) is None


def test_compteurs_incoherents() -> None:
    with pytest.raises(ValueError, match="incohérents"):
        taux_confirmation(1, 2)


def test_refusee_compte_comme_confirmee() -> None:
    assert "refusee" in STATUTS_CONFIRMES and "annulee" not in STATUTS_CONFIRMES


def test_taux_de_livraison_parmi_les_confirmees() -> None:
    assert taux_livraison(4, 3) == Decimal("75.0")
    assert taux_livraison(0, 0) is None
