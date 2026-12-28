"""Webhooks entrants de WAHA : signature, lecture des événements, adresses WhatsApp.

Une adresse WhatsApp est soit un téléphone (2250700000000@c.us), soit un identifiant caché
(123456789@lid). Un @lid n'est jamais pris pour un numéro de téléphone.
"""

import hashlib
import hmac
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any


class Refus(Exception):
    """Webhook refusé : signature absente ou fausse, ou corps illisible."""


# --- Adresses ---------------------------------------------------------------------------------

SUFFIXES_TELEPHONE = ("@c.us", "@s.whatsapp.net")


def est_lid(adresse: str) -> bool:
    return adresse.endswith("@lid") and adresse[:-4].isdigit()


def telephone_de(adresse: str | None) -> str | None:
    """Le téléphone E.164 d'une adresse @c.us ; None pour un @lid, un groupe ou autre chose."""
    if not adresse:
        return None
    for suffixe in SUFFIXES_TELEPHONE:
        if adresse.endswith(suffixe):
            chiffres = adresse.removesuffix(suffixe).split(":")[0]
            if chiffres.isdigit() and 7 <= len(chiffres) <= 15 and chiffres[0] != "0":
                return f"+{chiffres}"
    return None


def est_discussion_privee(adresse: str) -> bool:
    """Un client seul (pas un groupe, une chaîne, une diffusion ou un statut)."""
    return est_lid(adresse) or telephone_de(adresse) is not None


# --- Signature --------------------------------------------------------------------------------


def signer(corps: bytes, cle: str) -> str:
    return hmac.new(cle.encode(), corps, hashlib.sha512).hexdigest()


def verifier_signature(corps: bytes, signature: str | None, cle: str) -> None:
    """En-tête X-Webhook-Hmac : HMAC SHA-512 du corps brut, en hexadécimal."""
    if not cle:
        raise Refus("clé HMAC absente")
    if not signature or not hmac.compare_digest(signer(corps, cle), signature.strip().lower()):
        raise Refus("signature fausse")


# --- Événements -------------------------------------------------------------------------------


@dataclass(frozen=True)
class EtatSession:
    statut: str  # STOPPED, STARTING, SCAN_QR_CODE, WORKING, FAILED, PASSKEY_REQUIRED…
    moi: str | None  # adresse du numéro connecté (…@c.us), quand la session marche

    @property
    def telephone(self) -> str | None:
        return telephone_de(self.moi)


@dataclass(frozen=True)
class MessageRecu:
    id: str
    de: str  # adresse de l'expéditeur, @c.us ou @lid : on répond à la même
    recu_le: datetime
    type: str  # texte, vocal, media, position
    texte: str | None
    media_url: str | None
    media_type: str | None
    latitude: float | None
    longitude: float | None


@dataclass(frozen=True)
class ChangementStatut:
    statut: str
    moi: str | None


@dataclass(frozen=True)
class Evenement:
    session: str
    contenu: MessageRecu | ChangementStatut | None  # None : événement ignoré


def _date(valeur: Any) -> datetime:
    """Horodatage WAHA : en secondes pour un message (en millisecondes par prudence aussi)."""
    try:
        nombre = float(valeur)
    except (TypeError, ValueError):
        return datetime.now(UTC)
    if nombre > 1e11:
        nombre /= 1000
    return datetime.fromtimestamp(nombre, UTC)


def _dict(valeur: Any) -> dict[str, Any]:
    return valeur if isinstance(valeur, dict) else {}


def _nombre(valeur: Any) -> float | None:
    try:
        return float(valeur) if valeur is not None else None
    except (TypeError, ValueError):
        return None


def _message(p: dict[str, Any]) -> MessageRecu | None:
    de = p.get("from")
    if not isinstance(de, str) or not p.get("id") or p.get("fromMe"):
        return None
    # Groupes, statuts (stories), chaînes, diffusions : jamais un client. Écartés dès l'arrivée,
    # pour que leur contenu ne soit même pas mis en file.
    if not est_discussion_privee(de):
        return None
    texte = p.get("body") if isinstance(p.get("body"), str) else None
    media = _dict(p.get("media"))
    media_type = media.get("mimetype") if isinstance(media.get("mimetype"), str) else None
    media_url = media.get("url") if isinstance(media.get("url"), str) else None
    lieu = _dict(p.get("location"))
    latitude, longitude = _nombre(lieu.get("latitude")), _nombre(lieu.get("longitude"))
    if latitude is not None and longitude is not None:
        genre = "position"
    elif p.get("hasMedia") and media_type and media_type.startswith("audio/"):
        genre = "vocal"
    elif p.get("hasMedia"):
        genre = "media"
    else:
        genre = "texte"
    return MessageRecu(
        id=str(p["id"]),
        de=de,
        recu_le=_date(p.get("timestamp")),
        type=genre,
        texte=texte or None,
        media_url=media_url,
        media_type=media_type,
        latitude=latitude,
        longitude=longitude,
    )


def lire_evenement(donnees: dict[str, Any]) -> Evenement:
    session = donnees.get("session")
    if not isinstance(session, str) or not session:
        raise Refus("session absente")
    payload, moi = _dict(donnees.get("payload")), _dict(donnees.get("me"))
    match donnees.get("event"):
        case "message":
            return Evenement(session, _message(payload))
        case "session.status" if isinstance(payload.get("status"), str):
            adresse = moi.get("id") if isinstance(moi.get("id"), str) else None
            return Evenement(session, ChangementStatut(payload["status"], adresse))
        case _:
            return Evenement(session, None)
