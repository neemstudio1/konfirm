"""Connexion d'une boutique : adresse d'autorisation, échange du code, rafraîchissement.

Jeton d'accès hors ligne qui expire (expiring=1) : valable 1 h, avec un jeton de
rafraîchissement valable 90 jours. Ni les jetons ni le secret ne sont jamais journalisés.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx

AUTORISATIONS = ("read_orders", "read_products")


@dataclass(frozen=True)
class Appli:
    """L'app Shopify de Konfirm (SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET)."""

    client_id: str
    client_secret: str
    autorisations: tuple[str, ...] = AUTORISATIONS


@dataclass(frozen=True)
class Jetons:
    acces: str
    expire_le: datetime
    rafraichissement: str
    rafraichissement_expire_le: datetime
    autorisations: tuple[str, ...]


class EchecShopify(Exception):
    """Shopify a refusé ou n'a pas répondu. Le message ne contient ni jeton ni secret."""


def adresse_autorisation(appli: Appli, domaine: str, retour: str, state: str) -> str:
    parametres = urlencode(
        {
            "client_id": appli.client_id,
            "scope": ",".join(appli.autorisations),
            "redirect_uri": retour,
            "state": state,
        }
    )
    return f"https://{domaine}/admin/oauth/authorize?{parametres}"


def autorisations_manquantes(appli: Appli, accordees: tuple[str, ...]) -> list[str]:
    """write_x vaut aussi read_x chez Shopify."""
    donnees = set(accordees) | {a.replace("write_", "read_", 1) for a in accordees}
    return [a for a in appli.autorisations if a not in donnees]


def _lire_jetons(corps: object, maintenant: datetime) -> Jetons:
    if not isinstance(corps, dict):
        raise EchecShopify("réponse illisible")
    try:
        return Jetons(
            acces=str(corps["access_token"]),
            expire_le=maintenant + timedelta(seconds=int(corps["expires_in"])),
            rafraichissement=str(corps["refresh_token"]),
            rafraichissement_expire_le=maintenant
            + timedelta(seconds=int(corps["refresh_token_expires_in"])),
            autorisations=tuple(
                a.strip() for a in str(corps.get("scope", "")).split(",") if a.strip()
            ),
        )
    except (KeyError, TypeError, ValueError):
        raise EchecShopify("réponse sans jeton expirant") from None


async def _demander_jetons(
    http: httpx.AsyncClient, domaine: str, donnees: dict[str, str]
) -> Jetons:
    maintenant = datetime.now(UTC)
    try:
        reponse = await http.post(
            f"https://{domaine}/admin/oauth/access_token",
            data=donnees,
            headers={"Accept": "application/json"},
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
    return _lire_jetons(corps, maintenant)


async def echanger_code(http: httpx.AsyncClient, appli: Appli, domaine: str, code: str) -> Jetons:
    return await _demander_jetons(
        http,
        domaine,
        {
            "client_id": appli.client_id,
            "client_secret": appli.client_secret,
            "code": code,
            "expiring": "1",
        },
    )


async def rafraichir(
    http: httpx.AsyncClient, appli: Appli, domaine: str, rafraichissement: str
) -> Jetons:
    return await _demander_jetons(
        http,
        domaine,
        {
            "client_id": appli.client_id,
            "client_secret": appli.client_secret,
            "grant_type": "refresh_token",
            "refresh_token": rafraichissement,
        },
    )
