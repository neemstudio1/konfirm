"""Matrice des droits par rôle : seule source, validée le 23 déc. 2026.

L'API l'applique avec exige_droit(). La migration 0003 en recopie le contenu dans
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


_TOUS_SAUF_LIVREUR = frozenset(Role) - {Role.LIVREUR}
_DIRECTION = frozenset({Role.PROPRIETAIRE, Role.ADMINISTRATEUR})

MATRICE: dict[Droit, frozenset[Role]] = {
    Droit.EQUIPE_VOIR: _TOUS_SAUF_LIVREUR,
    Droit.EQUIPE_GERER: _DIRECTION,
    Droit.ORGANISATION_MODIFIER: _DIRECTION,
    Droit.AUDIT_VOIR: _DIRECTION,
    Droit.ORGANISATION_SUPPRIMER: frozenset({Role.PROPRIETAIRE}),
}


def a_droit(role: Role, droit: Droit) -> bool:
    return role in MATRICE[droit]


def paires() -> set[tuple[str, str]]:
    """Toutes les paires (rôle, droit) autorisées, pour comparer avec la base."""
    return {(str(r), str(d)) for d, roles in MATRICE.items() for r in roles}
