"""Compteurs des commandes (CLAUDE.md, section 3.2).

- Commandes reçues : toutes, hors commandes de test.
- Confirmées : statut ∈ {confirmée, envoyée, en livraison, livrée, refusée}.
- Taux de confirmation = confirmées ÷ reçues, en %, arrondi à 0,1 ; None sans commande.
- Taux de livraison = parmi les confirmées, part déjà livrée (« dcoh »), en %, arrondi à 0,1 ;
  None sans commande confirmée.
"""

from decimal import ROUND_HALF_UP, Decimal

STATUTS_CONFIRMES = frozenset({"confirmee", "envoyee", "en_livraison", "livree", "refusee"})


def _part(total: int, partie: int) -> Decimal | None:
    if total < 0 or partie < 0 or partie > total:
        raise ValueError("compteurs incohérents")
    if total == 0:
        return None
    return (Decimal(100 * partie) / total).quantize(Decimal("0.1"), ROUND_HALF_UP)


def taux_confirmation(recues: int, confirmees: int) -> Decimal | None:
    return _part(recues, confirmees)


def taux_livraison(confirmees: int, livrees: int) -> Decimal | None:
    """`livrees` : celles des confirmées qui sont déjà livrées."""
    return _part(confirmees, livrees)
