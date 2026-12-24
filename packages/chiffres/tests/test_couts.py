from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from konfirm_chiffres.couts import CoutMarche, CoutsPays, TarifAgence, couts_pays

AUJOURD_HUI = date(2026, 12, 24)
ML_SHIP = UUID(int=1)
AUTRE = UUID(int=2)

MARCHE_CI = [
    CoutMarche("CI", 2500, 1500, Decimal("0"), date(2026, 1, 1)),
    CoutMarche("CI", 3000, 1800, Decimal("2.5"), date(2026, 12, 1)),
    CoutMarche("SN", 2000, 1000, Decimal("0"), date(2026, 1, 1)),
]


def tarif(
    agence: UUID = ML_SHIP,
    marche: str = "CI",
    active: bool = True,
    cree_le: datetime = datetime(2026, 6, 1, tzinfo=UTC),
    frais: int = 200,
) -> TarifAgence:
    return TarifAgence(agence, active, cree_le, marche, 2000, 1000, Decimal("3"), frais)


def test_l_agence_active_remplace_les_tarifs_du_marche_et_ajoute_ses_frais() -> None:
    assert couts_pays("CI", MARCHE_CI, [tarif()], AUJOURD_HUI) == CoutsPays(
        livraison=2200, colis_refuse=1000, commission_pct=Decimal("3"),
        source="agence", agence_id=ML_SHIP,
    )  # fmt: skip


def test_sans_agence_ce_sont_les_couts_du_marche_en_vigueur() -> None:
    assert couts_pays("CI", MARCHE_CI, [], AUJOURD_HUI) == CoutsPays(
        3000, 1800, Decimal("2.5"), "marche"
    )
    # avant le changement du 1er décembre, l'ancien tarif
    assert couts_pays("CI", MARCHE_CI, [], date(2026, 11, 30)).livraison == 2500


def test_une_agence_en_pause_ou_d_un_autre_pays_ne_compte_pas() -> None:
    tarifs = [tarif(active=False), tarif(marche="SN")]
    assert couts_pays("CI", MARCHE_CI, tarifs, AUJOURD_HUI).source == "marche"
    assert couts_pays("SN", MARCHE_CI, tarifs, AUJOURD_HUI).source == "agence"


def test_deux_agences_actives_la_plus_ancienne_l_emporte() -> None:
    tarifs = [
        tarif(agence=AUTRE, cree_le=datetime(2026, 9, 1, tzinfo=UTC), frais=0),
        tarif(agence=ML_SHIP, cree_le=datetime(2026, 3, 1, tzinfo=UTC)),
    ]
    assert couts_pays("CI", [], tarifs, AUJOURD_HUI).agence_id == ML_SHIP


def test_pays_sans_cout_saisi_est_signale() -> None:
    assert couts_pays("CM", MARCHE_CI, [], AUJOURD_HUI) == CoutsPays(0, 0, Decimal(0), "aucun")
