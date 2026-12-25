"""Lecture d'une commande Shopify (corps JSON d'un webhook orders/*), sans rien calculer.

Les montants restent dans la devise de la boutique Shopify (Decimal) : la conversion en F CFA
est faite par packages/chiffres. Le téléphone reste brut : il est normalisé à l'ingestion.
"""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any
from urllib.parse import parse_qs, urlsplit


class CommandeIllisible(ValueError):
    """Le corps ne ressemble pas à une commande Shopify."""


@dataclass(frozen=True)
class LigneLue:
    produit_shopify: str | None
    variante_shopify: str | None
    titre: str | None
    unites: int
    prix_unitaire: Decimal


@dataclass(frozen=True)
class CommandeLue:
    shopify_id: str
    numero: str | None
    recue_le: datetime
    modifiee_le: datetime | None
    annulee: bool
    devise: str
    total: Decimal
    telephones: tuple[str, ...]  # candidats, du plus fiable au moins fiable
    nom_client: str | None
    adresse: str | None
    ville: str | None
    pays_adresse: str | None  # code ISO de l'adresse de livraison
    lignes: tuple[LigneLue, ...]
    utm_source: str | None
    utm_campaign: str | None


def _date(valeur: Any) -> datetime | None:
    if not valeur:
        return None
    try:
        return datetime.fromisoformat(str(valeur).replace("Z", "+00:00"))
    except ValueError:
        return None


def _decimal(valeur: Any) -> Decimal:
    try:
        return Decimal(str(valeur)) if valeur not in (None, "") else Decimal(0)
    except InvalidOperation:
        return Decimal(0)


def _texte(valeur: Any) -> str | None:
    texte = str(valeur).strip() if valeur is not None else ""
    return texte or None


def _id(valeur: Any) -> str | None:
    return str(valeur) if valeur not in (None, "", 0) else None


def _nom(*morceaux: Any) -> str | None:
    return _texte(" ".join(str(m).strip() for m in morceaux if m))


def lire_commande(corps: dict[str, Any]) -> CommandeLue:
    shopify_id = _id(corps.get("id"))
    recue_le = _date(corps.get("created_at"))
    if shopify_id is None or recue_le is None:
        raise CommandeIllisible("commande sans id ni date")
    livraison = corps.get("shipping_address") or {}
    facturation = corps.get("billing_address") or {}
    client = corps.get("customer") or {}
    adresse_client = client.get("default_address") or {}

    telephones = tuple(
        dict.fromkeys(
            t
            for t in (
                _texte(livraison.get("phone")),
                _texte(corps.get("phone")),
                _texte(client.get("phone")),
                _texte(facturation.get("phone")),
                _texte(adresse_client.get("phone")),
            )
            if t
        )
    )

    lignes = []
    for ligne in corps.get("line_items") or []:
        unites = ligne.get("current_quantity", ligne.get("quantity"))
        try:
            unites = int(unites)
        except (TypeError, ValueError):
            unites = 0
        if unites <= 0:  # ligne retirée de la commande
            continue
        lignes.append(
            LigneLue(
                produit_shopify=_id(ligne.get("product_id")),
                variante_shopify=_id(ligne.get("variant_id")),
                titre=_texte(ligne.get("title")),
                unites=unites,
                prix_unitaire=_decimal(ligne.get("price")),
            )
        )

    requete = parse_qs(urlsplit(str(corps.get("landing_site") or "")).query)

    total = corps.get("current_total_price")
    return CommandeLue(
        shopify_id=shopify_id,
        numero=_texte(corps.get("name")),
        recue_le=recue_le,
        modifiee_le=_date(corps.get("updated_at")),
        annulee=bool(corps.get("cancelled_at")),
        devise=(_texte(corps.get("currency")) or "XOF").upper(),
        total=_decimal(total if total not in (None, "") else corps.get("total_price")),
        telephones=telephones,
        nom_client=_nom(livraison.get("first_name"), livraison.get("last_name"))
        or _nom(client.get("first_name"), client.get("last_name")),
        adresse=_nom(livraison.get("address1"), livraison.get("address2")),
        ville=_texte(livraison.get("city")),
        pays_adresse=(_texte(livraison.get("country_code")) or "").upper() or None,
        lignes=tuple(lignes),
        utm_source=_texte(next(iter(requete.get("utm_source", [])), None)),
        utm_campaign=_texte(next(iter(requete.get("utm_campaign", [])), None)),
    )
