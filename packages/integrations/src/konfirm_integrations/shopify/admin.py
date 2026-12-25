"""API Admin GraphQL de Shopify : nom de la boutique et abonnements aux webhooks."""

from dataclasses import dataclass
from typing import Any

import httpx

from konfirm_integrations.shopify.oauth import EchecShopify

VERSION_API = "2026-10"

# Sujets demandés juste après la connexion. Les 3 webhooks de confidentialité
# (customers/data_request, customers/redact, shop/redact) se déclarent dans l'app Shopify.
SUJETS = ("ORDERS_CREATE", "ORDERS_UPDATED", "ORDERS_CANCELLED", "APP_UNINSTALLED")


async def graphql(
    http: httpx.AsyncClient,
    domaine: str,
    jeton: str,
    requete: str,
    variables: dict[str, Any] | None = None,
) -> dict[str, Any]:
    try:
        reponse = await http.post(
            f"https://{domaine}/admin/api/{VERSION_API}/graphql.json",
            json={"query": requete, "variables": variables or {}},
            headers={"X-Shopify-Access-Token": jeton},
            timeout=15,
        )
    except httpx.HTTPError as e:
        raise EchecShopify(f"Shopify injoignable ({type(e).__name__})") from None
    if reponse.status_code != 200:
        raise EchecShopify(f"Shopify a répondu {reponse.status_code}")
    try:
        corps = reponse.json()
    except ValueError:
        raise EchecShopify("réponse illisible") from None
    if not isinstance(corps, dict) or corps.get("errors"):
        raise EchecShopify("requête GraphQL refusée")
    donnees = corps.get("data")
    if not isinstance(donnees, dict):
        raise EchecShopify("réponse sans données")
    return donnees


async def nom_boutique(http: httpx.AsyncClient, domaine: str, jeton: str) -> str:
    donnees = await graphql(http, domaine, jeton, "query { shop { name } }")
    return str(donnees["shop"]["name"])


LISTER = """
query Abonnements($apres: String) {
  webhookSubscriptions(first: 100, after: $apres) {
    nodes { id topic uri }
    pageInfo { hasNextPage endCursor }
  }
}"""

CREER = """
mutation Creer($sujet: WebhookSubscriptionTopic!, $abonnement: WebhookSubscriptionInput!) {
  webhookSubscriptionCreate(topic: $sujet, webhookSubscription: $abonnement) {
    webhookSubscription { id }
    userErrors { field message }
  }
}"""

MODIFIER = """
mutation Modifier($id: ID!, $abonnement: WebhookSubscriptionInput!) {
  webhookSubscriptionUpdate(id: $id, webhookSubscription: $abonnement) {
    webhookSubscription { id }
    userErrors { field message }
  }
}"""


@dataclass(frozen=True)
class Bilan:
    crees: tuple[str, ...]
    deplaces: tuple[str, ...]  # existaient vers une ancienne adresse (tunnel changé)
    deja_la: tuple[str, ...]


def _verifier(resultat: dict[str, Any], champ: str) -> None:
    erreurs = (resultat.get(champ) or {}).get("userErrors") or []
    if erreurs:
        raise EchecShopify(
            "abonnement refusé : " + "; ".join(str(e.get("message")) for e in erreurs)
        )


async def installer_webhooks(
    http: httpx.AsyncClient, domaine: str, jeton: str, adresse: str
) -> Bilan:
    """Crée les abonnements qui manquent, sans doublon : on liste d'abord ceux qui existent.

    Un abonnement du même sujet vers une autre adresse (le tunnel a changé) est déplacé vers la
    nouvelle adresse plutôt que doublé.
    """
    existants: dict[str, list[tuple[str, str]]] = {}
    apres: str | None = None
    while True:
        page = (await graphql(http, domaine, jeton, LISTER, {"apres": apres}))[
            "webhookSubscriptions"
        ]
        for n in page["nodes"]:
            existants.setdefault(str(n["topic"]), []).append(
                (str(n["id"]), str(n.get("uri") or ""))
            )
        if not page["pageInfo"]["hasNextPage"]:
            break
        apres = page["pageInfo"]["endCursor"]

    crees: list[str] = []
    deplaces: list[str] = []
    deja_la: list[str] = []
    abonnement = {"uri": adresse, "format": "JSON"}
    for sujet in SUJETS:
        deja = existants.get(sujet, [])
        if any(uri == adresse for _, uri in deja):
            deja_la.append(sujet)
        elif deja:
            resultat = await graphql(
                http, domaine, jeton, MODIFIER, {"id": deja[0][0], "abonnement": abonnement}
            )
            _verifier(resultat, "webhookSubscriptionUpdate")
            deplaces.append(sujet)
        else:
            resultat = await graphql(
                http, domaine, jeton, CREER, {"sujet": sujet, "abonnement": abonnement}
            )
            _verifier(resultat, "webhookSubscriptionCreate")
            crees.append(sujet)
    return Bilan(tuple(crees), tuple(deplaces), tuple(deja_la))
