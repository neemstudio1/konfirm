"""Score d'un client (fiche J06) : calculé à la lecture, jamais stocké ni saisi.

Un client = un numéro de téléphone, toutes boutiques de l'organisation confondues.
Seules les commandes « tranchées » comptent : livrée, refusée à la porte, ou « n'a pas
commandé ». Les autres (en cours, annulées pour une autre raison, commandes de test) ne disent
rien de la fiabilité du client.

score = livrées ÷ (livrées + refusées + « pas commandé »), en % arrondi ; None sans aucune
commande tranchée (« pas encore de score »).
"""

from dataclasses import dataclass

# Motif « n'a pas commandé » (section 3.7) : le code que l'agent et l'écran écriront.
MOTIF_PAS_COMMANDE = "pas_commande"

SEUIL_FIDELE = 2  # livrées


@dataclass(frozen=True)
class Historique:
    commandes: int  # toutes, hors commandes de test
    livrees: int
    refusees: int
    pas_commande: int


def score_client(h: Historique) -> int | None:
    """De 0 (jamais livré) à 100 (toujours livré)."""
    if min(h.commandes, h.livrees, h.refusees, h.pas_commande) < 0:
        raise ValueError("compteurs négatifs")
    tranchees = h.livrees + h.refusees + h.pas_commande
    if tranchees == 0:
        return None
    return (200 * h.livrees + tranchees) // (2 * tranchees)  # arrondi, la moitié vers le haut


def risque_client(h: Historique) -> int | None:
    """Colonne « Risque » de l'écran Clients : l'envers du score (100 = jamais livré)."""
    score = score_client(h)
    return None if score is None else 100 - score


def niveau_risque(risque: int | None) -> str | None:
    """Faible sous 30, moyen sous 60, élevé au-delà (comme l'écran) ; None sans historique."""
    if risque is None:
        return None
    return "faible" if risque < 30 else "moyen" if risque < 60 else "eleve"


def segments(h: Historique, en_liste_noire: bool) -> list[str]:
    """Étiquettes de l'écran Clients : fidele, a_surveiller, bloque."""
    etiquettes: list[str] = []
    if h.livrees >= SEUIL_FIDELE and h.refusees + h.pas_commande == 0:
        etiquettes.append("fidele")
    if h.refusees + h.pas_commande >= 1:
        etiquettes.append("a_surveiller")
    if en_liste_noire:
        etiquettes.append("bloque")
    return etiquettes
