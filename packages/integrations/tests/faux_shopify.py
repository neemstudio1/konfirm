"""Un faux Shopify pour les tests : échange de code, rafraîchissement, GraphQL des webhooks."""

import base64
import hashlib
import hmac
import json
from typing import Any
from urllib.parse import parse_qs

import httpx

SECRET = "secret-client-de-test"
CLE = base64.urlsafe_b64encode(b"k" * 32).decode()


def signer_requete(parametres: dict[str, str], secret: str = SECRET) -> dict[str, str]:
    message = "&".join(f"{k}={v}" for k, v in sorted(parametres.items()))
    return {**parametres, "hmac": hmac.new(secret.encode(), message.encode(), "sha256").hexdigest()}


def signer_corps(corps: bytes, secret: str = SECRET) -> str:
    return base64.b64encode(hmac.new(secret.encode(), corps, hashlib.sha256).digest()).decode()


class FauxShopify:
    def __init__(self, autorisations: str = "read_orders,read_products") -> None:
        self.autorisations = autorisations
        self.abonnements: dict[str, dict[str, str]] = {}  # id → {topic, uri}
        self.echanges = 0
        self.rafraichissements = 0
        self.refuser_rafraichissement = False
        self.appels: list[str] = []

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.repondre)

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=self.transport())

    def _jetons(self, n: int) -> dict[str, Any]:
        return {
            "access_token": f"shpat_acces_{n}",
            "expires_in": 3600,
            "refresh_token": f"shprt_rafraichi_{n}",
            "refresh_token_expires_in": 7776000,
            "scope": self.autorisations,
        }

    def repondre(self, requete: httpx.Request) -> httpx.Response:
        chemin = requete.url.path
        self.appels.append(chemin)
        if chemin == "/admin/oauth/access_token":
            donnees = {k: v[0] for k, v in parse_qs(requete.content.decode()).items()}
            if donnees.get("client_secret") != SECRET:
                return httpx.Response(401)
            if donnees.get("grant_type") == "refresh_token":
                if self.refuser_rafraichissement:
                    return httpx.Response(400, json={"error": "invalid_grant"})
                self.rafraichissements += 1
                return httpx.Response(200, json=self._jetons(100 + self.rafraichissements))
            if donnees.get("code") != "code-ok" or donnees.get("expiring") != "1":
                return httpx.Response(400)
            self.echanges += 1
            return httpx.Response(200, json=self._jetons(self.echanges))
        if chemin.endswith("/graphql.json"):
            if not requete.headers.get("X-Shopify-Access-Token", "").startswith("shpat_"):
                return httpx.Response(401)
            corps = json.loads(requete.content)
            return httpx.Response(
                200, json={"data": self.graphql(corps["query"], corps["variables"])}
            )
        return httpx.Response(404)

    def graphql(self, requete: str, variables: dict[str, Any]) -> dict[str, Any]:
        if "shop {" in requete:
            return {"shop": {"name": "Kola Nutrition"}}
        if "webhookSubscriptions(" in requete:
            noeuds = [{"id": i, **a} for i, a in self.abonnements.items()]
            return {
                "webhookSubscriptions": {
                    "nodes": noeuds,
                    "pageInfo": {"hasNextPage": False, "endCursor": None},
                }
            }
        if "webhookSubscriptionCreate" in requete:
            ident = f"gid://shopify/WebhookSubscription/{len(self.abonnements) + 1}"
            self.abonnements[ident] = {
                "topic": variables["sujet"],
                "uri": variables["abonnement"]["uri"],
            }
            return {
                "webhookSubscriptionCreate": {
                    "webhookSubscription": {"id": ident},
                    "userErrors": [],
                }
            }
        if "webhookSubscriptionUpdate" in requete:
            self.abonnements[variables["id"]]["uri"] = variables["abonnement"]["uri"]
            return {
                "webhookSubscriptionUpdate": {
                    "webhookSubscription": {"id": variables["id"]},
                    "userErrors": [],
                }
            }
        raise AssertionError(f"requête inattendue : {requete}")


def commande_shopify(**autres: Any) -> dict[str, Any]:
    """Un corps de webhook orders/create, comme Shopify l'envoie (champs utiles)."""
    corps: dict[str, Any] = {
        "id": 5_500_000_001,
        "name": "#1001",
        "created_at": "2026-12-24T10:15:00+00:00",
        "updated_at": "2026-12-24T10:15:00+00:00",
        "cancelled_at": None,
        "currency": "XOF",
        "total_price": "25000.00",
        "current_total_price": "25000.00",
        "phone": None,
        "landing_site": "/products/creme?utm_source=facebook&utm_campaign=noel",
        "customer": {"first_name": "Awa", "last_name": "Koné", "phone": None},
        "shipping_address": {
            "first_name": "Awa",
            "last_name": "Koné",
            "phone": "07 07 12 34 56",
            "address1": "Cocody Riviera 2",
            "address2": None,
            "city": "Abidjan",
            "country_code": "CI",
        },
        "line_items": [
            {
                "product_id": 9_100_000_001,
                "variant_id": 4_100_000_001,
                "title": "Crème éclaircissante",
                "quantity": 2,
                "current_quantity": 2,
                "price": "12500.00",
            }
        ],
    }
    corps.update(autres)
    return corps
