"""Lecture des commandes passées d'une boutique (API Admin GraphQL), page par page.

Sans l'autorisation read_all_orders, Shopify ne montre que les 60 derniers jours ; avec, tout
l'historique. On ne garde que ce qu'il faut pour l'historique agrégé : date, pays de livraison,
commande de test ou non, et les produits des lignes. Aucune donnée personnelle n'est lue.
"""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from konfirm_integrations.shopify.admin import graphql
from konfirm_integrations.shopify.oauth import EchecShopify

AUTORISATION_TOUT = "read_all_orders"
JOURS_SANS_AUTORISATION = 60
JOURS_AVEC_AUTORISATION = 365

# Coût estimé d'une page : 50 commandes × (1 + 5 lignes), bien sous la limite de 1 000 points.
TAILLE_PAGE = 50

PAGE = """
query Commandes($recherche: String!, $apres: String) {
  orders(first: 50, after: $apres, query: $recherche, sortKey: CREATED_AT) {
    nodes {
      id
      createdAt
      test
      shippingAddress { countryCodeV2 }
      lineItems(first: 5) {
        nodes {
          title
          product { id }
          originalUnitPriceSet { shopMoney { amount currencyCode } }
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}"""

COMPTE = """
query Compte($recherche: String!) {
  ordersCount(query: $recherche, limit: null) { count }
}"""


@dataclass(frozen=True)
class LigneHistorique:
    produit_shopify: str | None  # n° Shopify (le même que dans les webhooks)
    titre: str | None
    prix: Decimal | None
    devise: str | None


@dataclass(frozen=True)
class CommandeHistorique:
    shopify_id: str
    creee_le: datetime
    test: bool
    pays: str | None  # code ISO de l'adresse de livraison
    lignes: tuple[LigneHistorique, ...]


@dataclass(frozen=True)
class Page:
    commandes: tuple[CommandeHistorique, ...]
    suivant: str | None  # curseur de la page suivante, None à la fin


def numero(gid: object) -> str | None:
    """gid://shopify/Product/123 → 123 (le n° des webhooks REST)."""
    if not isinstance(gid, str) or not gid:
        return None
    return gid.rsplit("/", 1)[-1] or None


def recherche(debut: datetime, fin: datetime) -> str:
    """Commandes créées dans [debut, fin[ (instants UTC)."""
    return f"created_at:>='{debut.isoformat()}' created_at:<'{fin.isoformat()}'"


def _ligne(n: dict[str, Any]) -> LigneHistorique:
    argent = ((n.get("originalUnitPriceSet") or {}).get("shopMoney")) or {}
    try:
        prix = Decimal(str(argent["amount"])) if argent.get("amount") is not None else None
    except InvalidOperation:
        prix = None
    return LigneHistorique(
        produit_shopify=numero((n.get("product") or {}).get("id")),
        titre=n.get("title") or None,
        prix=prix,
        devise=argent.get("currencyCode") or None,
    )


def _commande(n: dict[str, Any]) -> CommandeHistorique:
    shopify_id = numero(n.get("id"))
    if shopify_id is None:
        raise EchecShopify("commande sans identifiant")
    try:
        creee_le = datetime.fromisoformat(str(n["createdAt"]).replace("Z", "+00:00"))
    except (KeyError, ValueError):
        raise EchecShopify("commande sans date") from None
    pays = ((n.get("shippingAddress") or {}).get("countryCodeV2")) or None
    return CommandeHistorique(
        shopify_id=shopify_id,
        creee_le=creee_le,
        test=bool(n.get("test")),
        pays=str(pays).upper() if pays else None,
        lignes=tuple(_ligne(li) for li in ((n.get("lineItems") or {}).get("nodes") or [])),
    )


async def lire_page(
    http: httpx.AsyncClient,
    domaine: str,
    jeton: str,
    debut: datetime,
    fin: datetime,
    apres: str | None,
) -> Page:
    donnees = await graphql(
        http, domaine, jeton, PAGE, {"recherche": recherche(debut, fin), "apres": apres}
    )
    try:
        commandes = donnees["orders"]
        infos = commandes["pageInfo"]
        page = tuple(_commande(n) for n in commandes["nodes"])
    except (KeyError, TypeError):
        raise EchecShopify("réponse inattendue") from None
    return Page(page, infos.get("endCursor") if infos.get("hasNextPage") else None)


async def compter(
    http: httpx.AsyncClient, domaine: str, jeton: str, debut: datetime, fin: datetime
) -> int | None:
    """Nombre de commandes de la période, pour la barre de progression (None si inconnu)."""
    try:
        donnees = await graphql(http, domaine, jeton, COMPTE, {"recherche": recherche(debut, fin)})
        return int(donnees["ordersCount"]["count"])
    except (EchecShopify, KeyError, TypeError, ValueError):
        return None
