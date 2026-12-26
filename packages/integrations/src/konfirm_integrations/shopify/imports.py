"""Planification de l'import de l'historique d'une boutique (imports_shopify).

Période importée : du (aujourd'hui − 365 jours avec read_all_orders, − 60 jours sans) jusqu'à
la veille de la première connexion (les commandes suivantes arrivent par webhook). Les dates
sont au fuseau de l'organisation.

- Première connexion : toute la période autorisée.
- Reconnexion après l'ajout de read_all_orders : seulement les jours manquants avant le début
  déjà importé, sans doublon.
- « Relancer » : un import en erreur repart de son curseur ; sinon toute la période est
  importée de nouveau et remplace l'ancienne.

Fonctionne sur une connexion du serveur (retour Shopify) comme sur celle d'un membre (bouton
« Relancer », droits vérifiés par la RLS).
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from psycopg import AsyncConnection
from psycopg.rows import dict_row

from konfirm_integrations.shopify.historique import (
    AUTORISATION_TOUT,
    JOURS_AVEC_AUTORISATION,
    JOURS_SANS_AUTORISATION,
)


class ImportDejaEnCours(Exception):
    """Un import de cette boutique est déjà en attente ou en cours."""


@dataclass(frozen=True)
class Periode:
    du: date
    au: date


def jours_autorises(autorisations: list[str] | tuple[str, ...]) -> int:
    if AUTORISATION_TOUT in autorisations:
        return JOURS_AVEC_AUTORISATION
    return JOURS_SANS_AUTORISATION


def periode_a_importer(
    aujourd_hui: date,
    autorisations: list[str] | tuple[str, ...],
    fin: date,
    deja_du: date | None,
    relance: bool,
) -> Periode | None:
    """La période à demander à Shopify, ou None s'il n'y a rien à importer.

    fin : la veille de la première connexion. deja_du : début de ce qui est déjà importé.
    """
    du = aujourd_hui - timedelta(days=jours_autorises(autorisations))
    if du > fin:
        return None
    if relance or deja_du is None:
        return Periode(du, fin)
    if du < deja_du:
        return Periode(du, deja_du - timedelta(days=1))
    return None


async def planifier(
    cx: AsyncConnection[Any],
    boutique_id: UUID,
    relance: bool = False,
    maintenant: datetime | None = None,
) -> UUID | None:
    """Crée l'import à faire (ou remet en attente celui en erreur) ; None si rien à faire.

    Lève ImportDejaEnCours si un import est déjà en attente ou en cours. L'appelant valide la
    transaction, puis met la tâche importer_historique en file.
    """
    curseur = cx.cursor(row_factory=dict_row)
    await curseur.execute(
        "select b.autorisations, b.connectee_le, o.fuseau from boutiques b"
        " join organisations o on o.id = b.organisation_id where b.id = %s",
        (boutique_id,),
    )
    boutique = await curseur.fetchone()
    if boutique is None:
        raise LookupError("boutique introuvable")
    await curseur.execute(
        "select id, du, au, etat::text as etat from imports_shopify where boutique_id = %s"
        " order by cree_le desc",
        (boutique_id,),
    )
    imports = await curseur.fetchall()
    if any(i["etat"] in ("en_attente", "en_cours") for i in imports):
        raise ImportDejaEnCours(str(boutique_id))

    if relance and imports and imports[0]["etat"] == "erreur":
        await curseur.execute(
            "update imports_shopify set etat = 'en_attente' where id = %s returning id",
            (imports[0]["id"],),
        )
        reprise = await curseur.fetchone()
        return reprise["id"] if reprise else None

    fuseau = ZoneInfo(boutique["fuseau"])
    aujourd_hui = (maintenant or datetime.now(UTC)).astimezone(fuseau).date()
    if imports:
        fin = max(i["au"] for i in imports)  # la veille de la première connexion, fixée
    elif boutique["connectee_le"] is not None:
        fin = boutique["connectee_le"].astimezone(fuseau).date() - timedelta(days=1)
    else:
        fin = aujourd_hui - timedelta(days=1)
    finis = [i["du"] for i in imports if i["etat"] == "fini"]
    periode = periode_a_importer(
        aujourd_hui, boutique["autorisations"], fin, min(finis) if finis else None, relance
    )
    if periode is None:
        return None
    await curseur.execute(
        "insert into imports_shopify (boutique_id, du, au) values (%s, %s, %s) returning id",
        (boutique_id, periode.du, periode.au),
    )
    cree = await curseur.fetchone()
    return cree["id"] if cree else None
