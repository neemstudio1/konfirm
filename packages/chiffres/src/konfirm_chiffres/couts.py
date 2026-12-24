"""Coûts d'un pays (CLAUDE.md, M2 étape 3 ; prototype : mc() dans data/lifecycle.ts).

L'agence active du pays remplace les tarifs du marché, et ses frais par commande
s'ajoutent à la livraison. Sans agence, ce sont les coûts du marché en vigueur à la
date demandée. Fonction pure : l'appelant lui passe les lignes d'une seule organisation.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID


@dataclass(frozen=True)
class CoutMarche:
    """Une ligne de couts_marche."""

    marche_id: UUID
    livraison: int
    colis_refuse: int
    commission_pct: Decimal
    valide_depuis: date


@dataclass(frozen=True)
class Agence:
    """Une ligne de agences : une agence a un seul marché et porte ses tarifs."""

    id: UUID
    marche_id: UUID
    active: bool
    cree_le: datetime
    livraison: int
    colis_refuse: int
    commission_pct: Decimal
    frais_par_commande: int


@dataclass(frozen=True)
class CoutsPays:
    """Ce que coûte une commande dans un pays. Montants en F CFA entiers."""

    livraison: int  # par commande livrée, frais de l'agence compris
    colis_refuse: int  # coût d'un retour
    commission_pct: Decimal  # % de l'encaissé
    source: Literal["agence", "marche", "aucun"]
    agence_id: UUID | None = None


def couts_pays(
    marche_id: UUID,
    couts_marche: Iterable[CoutMarche],
    agences: Iterable[Agence],
    le: date,
) -> CoutsPays:
    """Coûts du marché `marche_id` à la date `le`.

    S'il y a plusieurs agences actives pour le pays, la plus ancienne l'emporte,
    comme dans le prototype (en attendant l'organisation des agences, M7).
    """
    actives = sorted(
        (a for a in agences if a.marche_id == marche_id and a.active),
        key=lambda a: (a.cree_le, str(a.id)),
    )
    if actives:
        a = actives[0]
        return CoutsPays(
            livraison=a.livraison + a.frais_par_commande,
            colis_refuse=a.colis_refuse,
            commission_pct=a.commission_pct,
            source="agence",
            agence_id=a.id,
        )
    en_vigueur = [c for c in couts_marche if c.marche_id == marche_id and c.valide_depuis <= le]
    if en_vigueur:
        c = max(en_vigueur, key=lambda c: c.valide_depuis)
        return CoutsPays(
            livraison=c.livraison,
            colis_refuse=c.colis_refuse,
            commission_pct=c.commission_pct,
            source="marche",
        )
    return CoutsPays(livraison=0, colis_refuse=0, commission_pct=Decimal(0), source="aucun")
