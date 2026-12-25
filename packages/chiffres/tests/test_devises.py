from decimal import Decimal

import pytest
from konfirm_chiffres.devises import en_francs


def test_fcfa_arrondi_au_franc() -> None:
    assert en_francs(Decimal("12500.00")) == 12500
    assert en_francs(Decimal("12499.50")) == 12500
    assert en_francs(Decimal("12499.49")) == 12499


def test_autre_devise_au_taux_du_marche() -> None:
    # 250 MAD à 61,5 F
    assert en_francs(Decimal("250.00"), Decimal("61.5")) == 15375


def test_taux_nul_refuse() -> None:
    with pytest.raises(ValueError):
        en_francs(Decimal(1), Decimal(0))
