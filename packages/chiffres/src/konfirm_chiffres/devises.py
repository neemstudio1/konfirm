"""Montants en F CFA (CLAUDE.md, 5.3) : entiers, jamais de flottants.

Une autre devise est convertie avec le taux fixe saisi dans le marché (taux_vers_xof, point
ouvert : taux fixe). Arrondi au franc le plus proche, la moitié vers le haut.
"""

from decimal import ROUND_HALF_UP, Decimal

DEVISES_FCFA = frozenset({"XOF", "XAF"})


def en_francs(montant: Decimal, taux_vers_xof: Decimal = Decimal(1)) -> int:
    if taux_vers_xof <= 0:
        raise ValueError("le taux doit être positif")
    return int((montant * taux_vers_xof).quantize(Decimal(1), rounding=ROUND_HALF_UP))
