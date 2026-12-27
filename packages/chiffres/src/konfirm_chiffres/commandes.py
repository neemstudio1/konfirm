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


# Trajet des commandes (section 3.7) : 4 arrêts et une sortie de route. Chaque statut est dans
# exactement une étape ; une commande de test ne compte dans aucune.
ETAPES: dict[str, tuple[str, ...]] = {
    "confirmer": ("nouvelle", "contactee", "discussion", "a_traiter"),
    "relancer": ("injoignable", "reportee", "liste_attente"),
    "route": ("confirmee", "envoyee", "en_livraison"),
    "livrees": ("livree",),
    "perdues": ("annulee", "refusee"),
}


def etape_de(statut: str) -> str:
    for etape, statuts in ETAPES.items():
        if statut in statuts:
            return etape
    raise ValueError(f"statut inconnu : {statut}")


def trajet(par_statut: dict[str, tuple[int, int]]) -> dict[str, dict[str, int | Decimal | None]]:
    """Commandes et montant par étape, et leur part du total.

    `par_statut` : statut → (commandes, montant), hors commandes de test.
    """
    total = sum(n for n, _ in par_statut.values())
    resultat: dict[str, dict[str, int | Decimal | None]] = {}
    for etape, statuts in ETAPES.items():
        n = sum(par_statut.get(s, (0, 0))[0] for s in statuts)
        montant = sum(par_statut.get(s, (0, 0))[1] for s in statuts)
        resultat[etape] = {"commandes": n, "montant": montant, "part": _part(total, n)}
    return resultat
