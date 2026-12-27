"""Mode QR code : WAHA, hébergé par nous dans Docker (moteur GOWS).

Seuls l'API et le worker lui parlent (en-tête X-Api-Key) ; le navigateur jamais. Une session WAHA
par numéro, créée avec l'organisation et le numéro dans ses métadonnées, et un webhook signé
(HMAC SHA-512) vers l'adresse interne de l'API.
"""

import json
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urlsplit

import httpx

from konfirm_integrations.whatsapp.evenements import (
    EtatSession,
    Evenement,
    Refus,
    lire_evenement,
    telephone_de,
    verifier_signature,
)

EVENEMENTS = ["message", "session.status"]
DELAI = httpx.Timeout(15.0, connect=5.0)


class EchecWaha(Exception):
    """WAHA injoignable ou réponse inattendue (jamais de clé dans le message)."""


@dataclass(frozen=True)
class Fichier:
    contenu: bytes
    type_mime: str


class Waha:
    def __init__(self, http: httpx.AsyncClient, url: str, cle_api: str, cle_hmac: str = "") -> None:
        self.http, self.url, self.cle_hmac = http, url.rstrip("/"), cle_hmac
        self._entetes = {"X-Api-Key": cle_api}

    async def _appel(
        self,
        methode: str,
        chemin: str,
        *,
        accepter_404: bool = False,
        entetes: dict[str, str] | None = None,
        **kw: Any,
    ) -> httpx.Response | None:
        try:
            reponse = await self.http.request(
                methode,
                f"{self.url}{chemin}",
                headers={**self._entetes, **(entetes or {})},
                timeout=DELAI,
                **kw,
            )
        except httpx.HTTPError as e:
            raise EchecWaha(f"WAHA injoignable ({type(e).__name__})") from None
        if reponse.status_code == 404 and accepter_404:
            return None
        if reponse.status_code >= 400:
            raise EchecWaha(f"WAHA a répondu {reponse.status_code} à {methode} {chemin}")
        return reponse

    @staticmethod
    def _json(reponse: httpx.Response | None) -> dict[str, Any]:
        if reponse is None:
            return {}
        try:
            donnees = reponse.json()
        except ValueError:
            raise EchecWaha("réponse illisible de WAHA") from None
        return donnees if isinstance(donnees, dict) else {}

    # --- Interface commune --------------------------------------------------------------------

    async def envoyer(self, session: str, destinataire: str, texte: str) -> str:
        reponse = await self._appel(
            "POST",
            "/api/sendText",
            json={"session": session, "chatId": destinataire, "text": texte},
        )
        identifiant = self._json(reponse).get("id")
        if isinstance(identifiant, dict):  # selon le moteur : {"_serialized": "…"}
            identifiant = identifiant.get("_serialized")
        return str(identifiant or "")

    def recevoir(self, corps: bytes, signature: str | None) -> Evenement:
        verifier_signature(corps, signature, self.cle_hmac)
        try:
            donnees = json.loads(corps)
        except ValueError:
            raise Refus("corps illisible") from None
        return lire_evenement(donnees if isinstance(donnees, dict) else {})

    async def statut(self, session: str) -> EtatSession | None:
        reponse = await self._appel(
            "GET", f"/api/sessions/{quote(session, safe='')}", accepter_404=True
        )
        if reponse is None:
            return None
        donnees = self._json(reponse)
        moi: dict[str, Any] = donnees["me"] if isinstance(donnees.get("me"), dict) else {}
        return EtatSession(
            statut=str(donnees.get("status") or "STOPPED"),
            moi=moi.get("id") if isinstance(moi.get("id"), str) else None,
        )

    async def sante(self) -> bool:
        try:
            await self._appel("GET", "/ping")
        except EchecWaha:
            return False
        return True

    # --- Propres au mode QR -------------------------------------------------------------------

    async def creer_session(
        self, session: str, metadonnees: dict[str, str], url_webhook: str
    ) -> None:
        if not self.cle_hmac:
            raise EchecWaha("clé HMAC des webhooks absente")
        await self._appel(
            "POST",
            "/api/sessions",
            json={
                "name": session,
                "start": True,
                "config": {
                    "metadata": metadonnees,
                    "webhooks": [
                        {
                            "url": url_webhook,
                            "events": EVENEMENTS,
                            "hmac": {"key": self.cle_hmac},
                            "retries": {"policy": "exponential", "delaySeconds": 2, "attempts": 6},
                        }
                    ],
                },
            },
        )

    async def relancer(self, session: str) -> bool:
        """Repart de zéro pour afficher un nouveau QR. False si la session n'existe pas."""
        nom = quote(session, safe="")
        if await self._appel("POST", f"/api/sessions/{nom}/stop", accepter_404=True) is None:
            return False
        await self._appel("POST", f"/api/sessions/{nom}/logout", accepter_404=True)
        await self._appel("POST", f"/api/sessions/{nom}/start", accepter_404=True)
        return True

    async def deconnecter(self, session: str) -> None:
        """Déconnecte l'appareil et arrête la session (sa configuration reste chez WAHA)."""
        nom = quote(session, safe="")
        await self._appel("POST", f"/api/sessions/{nom}/stop", accepter_404=True)
        await self._appel("POST", f"/api/sessions/{nom}/logout", accepter_404=True)

    async def qr(self, session: str) -> str:
        """Le QR à scanner, en image prête pour une balise <img> (data:image/png;base64,…)."""
        reponse = await self._appel(
            "GET",
            f"/api/{quote(session, safe='')}/auth/qr",
            params={"format": "image"},
            entetes={"Accept": "application/json"},
        )
        donnees = self._json(reponse)
        if not isinstance(donnees.get("data"), str):
            raise EchecWaha("QR absent de la réponse de WAHA")
        return f"data:{donnees.get('mimetype') or 'image/png'};base64,{donnees['data']}"

    async def telephone_du_lid(self, session: str, lid: str) -> str | None:
        """Le téléphone d'un identifiant caché, s'il est connu (sinon None)."""
        reponse = await self._appel(
            "GET",
            f"/api/{quote(session, safe='')}/lids/{quote(lid, safe='')}",
            accepter_404=True,
        )
        pn = self._json(reponse).get("pn")
        return telephone_de(pn) if isinstance(pn, str) else None

    async def telecharger(self, url: str) -> Fichier:
        """Un fichier reçu (WAHA ne le garde que quelques minutes). Seulement chez WAHA."""
        chemin = urlsplit(url).path
        if not chemin.startswith("/api/files/"):
            raise EchecWaha("adresse de fichier inattendue")
        reponse = await self._appel("GET", chemin)
        if reponse is None:  # impossible sans accepter_404
            raise EchecWaha("fichier absent")
        type_mime = reponse.headers.get("content-type", "application/octet-stream")
        return Fichier(reponse.content, type_mime.split(";")[0].strip())
