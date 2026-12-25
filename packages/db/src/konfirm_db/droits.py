"""Matrice des droits par rôle : seule source (J03 le 23 déc. 2026, J04 le 24 déc.).

L'API l'applique avec exige_droit(). Les migrations 0003 et 0004 en recopient le contenu dans
technique.droits_roles pour la RLS ; un test vérifie que les deux sont identiques.
Chaque module ajoute ses droits ici, puis dans une nouvelle migration.
"""

from enum import StrEnum


class Role(StrEnum):
    PROPRIETAIRE = "proprietaire"
    ADMINISTRATEUR = "administrateur"
    MEDIA_BUYER = "media_buyer"
    LOGISTIQUE = "logistique"
    CONFIRMATRICE = "confirmatrice"
    LIVREUR = "livreur"


class Droit(StrEnum):
    EQUIPE_VOIR = "equipe.voir"
    # Inviter, changer un rôle, retirer un membre.
    EQUIPE_GERER = "equipe.gerer"
    ORGANISATION_MODIFIER = "organisation.modifier"
    AUDIT_VOIR = "audit.voir"
    # Transférer ou supprimer l'organisation.
    ORGANISATION_SUPPRIMER = "organisation.supprimer"
    # Marchés, coûts, boutiques, agences, transitaires, réglages, objectifs.
    CONFIGURATION_VOIR = "configuration.voir"
    CONFIGURATION_MODIFIER = "configuration.modifier"
    # Comptes de trésorerie : ni la confirmatrice ni le livreur.
    TRESORERIE_VOIR = "tresorerie.voir"
    TRESORERIE_GERER = "tresorerie.gerer"


_TOUS_SAUF_LIVREUR = frozenset(Role) - {Role.LIVREUR}
_DIRECTION = frozenset({Role.PROPRIETAIRE, Role.ADMINISTRATEUR})

MATRICE: dict[Droit, frozenset[Role]] = {
    Droit.EQUIPE_VOIR: _TOUS_SAUF_LIVREUR,
    Droit.EQUIPE_GERER: _DIRECTION,
    Droit.ORGANISATION_MODIFIER: _DIRECTION,
    Droit.AUDIT_VOIR: _DIRECTION,
    Droit.ORGANISATION_SUPPRIMER: frozenset({Role.PROPRIETAIRE}),
    Droit.CONFIGURATION_VOIR: _TOUS_SAUF_LIVREUR,
    Droit.CONFIGURATION_MODIFIER: _DIRECTION,
    Droit.TRESORERIE_VOIR: _DIRECTION,
    Droit.TRESORERIE_GERER: _DIRECTION,
}


def a_droit(role: Role, droit: Droit) -> bool:
    return role in MATRICE[droit]


def paires() -> set[tuple[str, str]]:
    """Toutes les paires (rôle, droit) autorisées, pour comparer avec la base."""
    return {(str(r), str(d)) for d, roles in MATRICE.items() for r in roles}
