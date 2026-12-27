"""Service unique de changement de statut d'une commande (J07, CLAUDE.md 5.3).

Tout changement de statut passe par `changer_statut` : il change la commande et, par le
déclencheur technique.tracer_statut, écrit historique_statuts dans la même transaction, avec
l'auteur (humain, agent, livreur, import) et le membre connecté. Une commande n'est jamais
supprimée : on l'annule par son statut.
"""

from collections.abc import Sequence
from typing import Any, Literal
from uuid import UUID

from psycopg import AsyncConnection

Auteur = Literal["humain", "agent", "livreur", "import"]

STATUTS = (
    "nouvelle", "contactee", "discussion", "a_traiter", "confirmee", "reportee", "liste_attente",
    "injoignable", "annulee", "envoyee", "en_livraison", "livree", "refusee",
)  # fmt: skip

# Motifs (section 3.7), codes communs avec le prototype et l'agent.
MOTIFS: dict[str, str] = {
    "pas_reponse": "Pas de réponse",
    "sans_whatsapp": "Numéro sans WhatsApp",
    "numero_invalide": "Numéro invalide",
    "pas_commande": "N’a pas commandé",
    "prix": "Prix contesté",
    "change_avis": "A changé d’avis",
    "doublon": "Doublon",
    "hors_zone": "Adresse hors zone",
    "absent": "Absent à la livraison",
    "refus_porte": "Refus à la porte",
    "test_pas_interesse": "Test : ne veut pas attendre",
}

# Sortie de route ou injoignable : on dit pourquoi, pour l'analyse des pertes.
MOTIF_OBLIGATOIRE = frozenset({"annulee", "refusee", "injoignable"})


class ChangementRefuse(ValueError):
    """Statut ou motif invalide : le message s'affiche tel quel à l'utilisateur."""


def verifier(statut: str, motif: str | None) -> None:
    if statut not in STATUTS:
        raise ChangementRefuse("Statut inconnu")
    if motif is not None and motif not in MOTIFS:
        raise ChangementRefuse("Motif inconnu")
    if motif is None and statut in MOTIF_OBLIGATOIRE:
        raise ChangementRefuse("Choisis un motif pour ce statut")


async def changer_statut(
    cx: AsyncConnection[Any],
    ids: Sequence[UUID],
    statut: str,
    motif: str | None,
    par: Auteur,
) -> list[UUID]:
    """Change le statut des commandes visibles (RLS) ; renvoie celles qui ont changé.

    À appeler dans une transaction. La date de livraison suit le statut : posée au passage en
    « livrée », effacée si la commande en ressort.
    """
    verifier(statut, motif)
    await cx.execute("select set_config('konfirm.par', %s, true)", (par,))
    curseur = await cx.execute(
        "update commandes set statut = %(s)s::statut_commande, motif = %(m)s,"
        " livree_le = case when %(s)s = 'livree' then coalesce(livree_le, now()) end"
        " where id = any(%(ids)s) and statut is distinct from %(s)s::statut_commande"
        " returning id",
        {"s": statut, "m": motif, "ids": list(ids)},
    )
    changees = [r[0] if isinstance(r, tuple) else r["id"] for r in await curseur.fetchall()]
    await cx.execute("select set_config('konfirm.par', '', true)")
    return changees
