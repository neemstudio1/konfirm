from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from konfirm_chiffres.couts import Agence, CoutMarche, CoutsPays, couts_pays

AUJOURD_HUI = date(2026, 12, 24)
CI, SN, CM = UUID(int=101), UUID(int=102), UUID(int=103)
ML_SHIP = UUID(int=1)
AUTRE = UUID(int=2)

COUTS = [
    CoutMarche(CI, 2500, 1500, Decimal("0"), date(2026, 1, 1)),
    CoutMarche(CI, 3000, 1800, Decimal("2.5"), date(2026, 12, 1)),
    CoutMarche(SN, 2000, 1000, Decimal("0"), date(2026, 1, 1)),
]


def agence(
    id: UUID = ML_SHIP,
    marche_id: UUID = CI,
    active: bool = True,
    cree_le: datetime = datetime(2026, 6, 1, tzinfo=UTC),
    frais: int = 200,
) -> Agence:
    return Agence(id, marche_id, active, cree_le, 2000, 1000, Decimal("3"), frais)


def test_l_agence_active_remplace_les_tarifs_du_marche_et_ajoute_ses_frais() -> None:
    assert couts_pays(CI, COUTS, [agence()], AUJOURD_HUI) == CoutsPays(
        livraison=2200, colis_refuse=1000, commission_pct=Decimal("3"),
        source="agence", agence_id=ML_SHIP,
    )  # fmt: skip


def test_sans_agence_ce_sont_les_couts_du_marche_en_vigueur() -> None:
    assert couts_pays(CI, COUTS, [], AUJOURD_HUI) == CoutsPays(3000, 1800, Decimal("2.5"), "marche")
    # avant le changement du 1er décembre, l'ancien tarif
    assert couts_pays(CI, COUTS, [], date(2026, 11, 30)).livraison == 2500


def test_une_agence_en_pause_ou_d_un_autre_marche_ne_compte_pas() -> None:
    agences = [agence(active=False), agence(id=AUTRE, marche_id=SN)]
    assert couts_pays(CI, COUTS, agences, AUJOURD_HUI).source == "marche"
    assert couts_pays(SN, COUTS, agences, AUJOURD_HUI).agence_id == AUTRE


def test_deux_agences_actives_la_plus_ancienne_l_emporte() -> None:
    agences = [
        agence(id=AUTRE, cree_le=datetime(2026, 9, 1, tzinfo=UTC), frais=0),
        agence(id=ML_SHIP, cree_le=datetime(2026, 3, 1, tzinfo=UTC)),
    ]
    assert couts_pays(CI, [], agences, AUJOURD_HUI).agence_id == ML_SHIP


def test_marche_sans_cout_saisi_est_signale() -> None:
    assert couts_pays(CM, COUTS, [], AUJOURD_HUI) == CoutsPays(0, 0, Decimal(0), "aucun")
