import pytest
from konfirm_chiffres.clients import Historique, risque_client, score_client, segments


def test_score_sans_commande_tranchee() -> None:
    assert score_client(Historique(commandes=3, livrees=0, refusees=0, pas_commande=0)) is None


@pytest.mark.parametrize(
    ("livrees", "refusees", "pas_commande", "score"),
    [
        (4, 0, 0, 100),
        (0, 1, 0, 0),
        (0, 0, 2, 0),
        (2, 1, 0, 67),  # 66,67 → 67
        (1, 1, 0, 50),
        (1, 0, 2, 33),
        (5, 1, 2, 63),  # 62,5 → 63 (la moitié vers le haut)
    ],
)
def test_score(livrees: int, refusees: int, pas_commande: int, score: int) -> None:
    h = Historique(livrees + refusees + pas_commande, livrees, refusees, pas_commande)
    assert score_client(h) == score


def test_les_commandes_en_cours_ne_changent_pas_le_score() -> None:
    assert score_client(Historique(10, 2, 0, 0)) == score_client(Historique(2, 2, 0, 0))


def test_compteurs_negatifs_refuses() -> None:
    with pytest.raises(ValueError, match="négatifs"):
        score_client(Historique(1, -1, 0, 0))


def test_segments() -> None:
    assert segments(Historique(3, 2, 0, 0), en_liste_noire=False) == ["fidele"]
    assert segments(Historique(3, 2, 1, 0), en_liste_noire=False) == ["a_surveiller"]
    assert segments(Historique(1, 0, 0, 1), en_liste_noire=True) == ["a_surveiller", "bloque"]
    assert segments(Historique(1, 1, 0, 0), en_liste_noire=False) == []


def test_risque_est_l_envers_du_score() -> None:
    assert risque_client(Historique(4, 3, 1, 0)) == 25
    assert risque_client(Historique(2, 0, 0, 0)) is None


def test_niveau_de_risque() -> None:
    from konfirm_chiffres.clients import niveau_risque

    assert [niveau_risque(r) for r in (None, 0, 29, 30, 59, 60, 100)] == [
        None, "faible", "faible", "moyen", "moyen", "eleve", "eleve",
    ]  # fmt: skip
