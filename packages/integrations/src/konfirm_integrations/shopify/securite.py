"""Vérifications de tout ce qui arrive de Shopify : domaine, signatures HMAC, state OAuth.

Toutes les comparaisons de signatures sont à temps constant (hmac.compare_digest).
"""

import base64
import binascii
import hashlib
import hmac
import json
import re
import secrets
import time
from collections.abc import Mapping
from dataclasses import dataclass
from uuid import UUID

from konfirm_integrations.chiffrement import Coffre

DOMAINE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9\-]*\.myshopify\.com$")
DUREE_STATE_SECONDES = 600


class Refus(Exception):
    """Une vérification a échoué. Le message dit laquelle, jamais la valeur reçue."""


def domaine_valide(domaine: str) -> bool:
    return bool(DOMAINE.fullmatch(domaine))


def normaliser_domaine(saisie: str) -> str:
    """« https://Ma-Boutique.myshopify.com/ » → « ma-boutique.myshopify.com » ; Refus sinon."""
    domaine = saisie.strip().lower()
    for prefixe in ("https://", "http://"):
        domaine = domaine.removeprefix(prefixe)
    domaine = domaine.split("/", 1)[0]
    if not domaine_valide(domaine):
        raise Refus("domaine")
    return domaine


def verifier_hmac_requete(parametres: Mapping[str, str], secret: str) -> None:
    """Retour OAuth : signature des paramètres de l'adresse (sauf hmac), triés, en hexadécimal."""
    recu = parametres.get("hmac")
    if not recu:
        raise Refus("hmac")
    message = "&".join(
        f"{cle}={valeur}"
        for cle, valeur in sorted(parametres.items())
        if cle not in ("hmac", "signature")
    )
    attendu = hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(attendu, recu.lower()):
        raise Refus("hmac")


def verifier_hmac_webhook(corps: bytes, entete: str | None, secret: str) -> None:
    """Webhook : signature du corps brut, en base64 (en-tête X-Shopify-Hmac-Sha256)."""
    if not entete:
        raise Refus("hmac")
    attendu = base64.b64encode(hmac.new(secret.encode(), corps, hashlib.sha256).digest())
    if not hmac.compare_digest(attendu, entete.strip().encode()):
        raise Refus("hmac")


# --- State OAuth ---------------------------------------------------------------------------


@dataclass(frozen=True)
class State:
    organisation_id: UUID
    utilisateur_id: UUID
    domaine: str
    expire_le: int  # secondes depuis 1970


def _b64(donnees: bytes) -> str:
    return base64.urlsafe_b64encode(donnees).decode().rstrip("=")


def _deb64(texte: str) -> bytes:
    return base64.urlsafe_b64decode(texte + "=" * (-len(texte) % 4))


def signer_state(
    coffre: Coffre,
    organisation_id: UUID,
    utilisateur_id: UUID,
    domaine: str,
    maintenant: float | None = None,
) -> str:
    """State signé par l'API : organisation, utilisateur, boutique, nombre aléatoire, expiration."""
    expire = int(maintenant if maintenant is not None else time.time()) + DUREE_STATE_SECONDES
    contenu = json.dumps(
        {
            "o": str(organisation_id),
            "u": str(utilisateur_id),
            "d": domaine,
            "n": secrets.token_urlsafe(16),
            "e": expire,
        },
        separators=(",", ":"),
    ).encode()
    return f"{_b64(contenu)}.{_b64(coffre.signer(contenu))}"


def lire_state(coffre: Coffre, state: str | None, maintenant: float | None = None) -> State:
    """Vérifie la signature puis l'expiration ; Refus("state") sinon."""
    if not state or state.count(".") != 1:
        raise Refus("state")
    partie, signature = state.split(".")
    try:
        contenu, recue = _deb64(partie), _deb64(signature)
    except (binascii.Error, ValueError):
        raise Refus("state") from None
    if not hmac.compare_digest(coffre.signer(contenu), recue):
        raise Refus("state")
    try:
        d = json.loads(contenu)
        lu = State(UUID(d["o"]), UUID(d["u"]), str(d["d"]), int(d["e"]))
    except (ValueError, KeyError, TypeError):
        raise Refus("state") from None
    if lu.expire_le < (maintenant if maintenant is not None else time.time()):
        raise Refus("state")
    return lu
