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

    marche: str
    livraison: int
    colis_refuse: int
    commission_pct: Decimal
    valide_depuis: date


@dataclass(frozen=True)
class TarifAgence:
    """Une ligne de agence_tarifs_pays, avec l'état de son agence."""

    agence_id: UUID
    agence_active: bool
    agence_cree_le: datetime
    marche: str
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
    marche: str,
    couts_marche: Iterable[CoutMarche],
    tarifs_agences: Iterable[TarifAgence],
    le: date,
) -> CoutsPays:
    """Coûts du pays `marche` à la date `le`.

    S'il y a plusieurs agences actives pour le pays, la plus ancienne l'emporte,
    comme dans le prototype (en attendant l'organisation des agences, M7).
    """
    actives = sorted(
        (t for t in tarifs_agences if t.marche == marche and t.agence_active),
        key=lambda t: (t.agence_cree_le, str(t.agence_id)),
    )
    if actives:
        t = actives[0]
        return CoutsPays(
            livraison=t.livraison + t.frais_par_commande,
            colis_refuse=t.colis_refuse,
            commission_pct=t.commission_pct,
            source="agence",
            agence_id=t.agence_id,
        )
    en_vigueur = [c for c in couts_marche if c.marche == marche and c.valide_depuis <= le]
    if en_vigueur:
        c = max(en_vigueur, key=lambda c: c.valide_depuis)
        return CoutsPays(
            livraison=c.livraison,
            colis_refuse=c.colis_refuse,
            commission_pct=c.commission_pct,
            source="marche",
        )
    return CoutsPays(livraison=0, colis_refuse=0, commission_pct=Decimal(0), source="aucun")
