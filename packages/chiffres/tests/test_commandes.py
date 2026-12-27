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


def test_chaque_statut_est_dans_une_seule_etape() -> None:
    from konfirm_chiffres.commandes import ETAPES, etape_de

    tous = [s for statuts in ETAPES.values() for s in statuts]
    assert len(tous) == len(set(tous)) == 13
    assert etape_de("a_traiter") == "confirmer" and etape_de("refusee") == "perdues"


def test_trajet_compte_et_montant_par_etape() -> None:
    from konfirm_chiffres.commandes import trajet

    t = trajet({"nouvelle": (2, 30000), "contactee": (1, 15000), "livree": (1, 20000)})
    assert t["confirmer"] == {"commandes": 3, "montant": 45000, "part": Decimal("75.0")}
    assert t["livrees"]["part"] == Decimal("25.0")
    assert t["perdues"] == {"commandes": 0, "montant": 0, "part": Decimal("0.0")}
    assert trajet({})["route"]["part"] is None
