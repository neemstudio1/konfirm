"""Mode QR code : WAHA, hébergé par nous dans Docker (moteur GOWS).

Seuls l'API et le worker lui parlent (en-tête X-Api-Key) ; le navigateur jamais. Une session WAHA
par numéro, créée avec l'organisation et le numéro dans ses métadonnées, et un webhook signé
(HMAC SHA-512) vers l'adresse interne de l'API.
"""

import json
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urlsplit

import httpx

from konfirm_integrations.whatsapp.evenements import (
    EtatSession,
    Evenement,
    Limites,
    Refus,
    lire_evenement,
    lire_limites,
    telephone_de,
    verifier_signature,
)

# message.ack : les coches (livré, lu) de nos messages, pour les règles 47 et 48.
# message.any : les messages reçus et ceux écrits depuis le téléphone connecté (J10).
EVENEMENTS = ["message.any", "session.status", "message.ack"]
DELAI = httpx.Timeout(15.0, connect=5.0)
_CODE_WHATSAPP = re.compile(r"\berror\s*(463|475)\b", re.I)


class EchecWaha(Exception):
    """WAHA injoignable ou réponse inattendue (jamais de clé dans le message).

    `incertain` : la demande a pu arriver (délai dépassé après l'envoi) ; un message peut donc
    être parti. On ne le renvoie jamais (pas de doublon).
    """

    def __init__(
        self, message: str, code: int | None = None, corps: str = "", incertain: bool = False
    ) -> None:
        super().__init__(message)
        self.code, self.corps, self.incertain = code, corps[:2000], incertain

    @property
    def motif(self) -> str:
        """Le motif à retenir : erreur_463, erreur_475, erreur_401, 403, 429, incertain, autre."""
        trouve = _CODE_WHATSAPP.search(self.corps)
        if trouve:
            return f"erreur_{trouve.group(1)}"
        if self.code in (401, 403, 429):
            return f"erreur_{self.code}"
        if self.incertain:
            return "incertain"
        return "injoignable" if self.code is None else "autre"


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
        except (httpx.ConnectError, httpx.ConnectTimeout) as e:  # rien n'est parti
            raise EchecWaha(f"WAHA injoignable ({type(e).__name__})") from None
        except httpx.HTTPError as e:  # la demande a pu arriver
            raise EchecWaha(f"WAHA sans réponse ({type(e).__name__})", incertain=True) from None
        if reponse.status_code == 404 and accepter_404:
            return None
        if reponse.status_code >= 400:
            raise EchecWaha(
                f"WAHA a répondu {reponse.status_code} à {methode} {chemin.split('?')[0]}",
                code=reponse.status_code,
                corps=reponse.text,
            )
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

    # --- Attitude humaine (règles 21-26) -------------------------------------------------------

    async def vu(self, session: str, destinataire: str) -> None:
        """Marque comme lus les messages du client (« vu », règle 21)."""
        await self._appel(
            "POST", "/api/sendSeen", json={"session": session, "chatId": destinataire}
        )

    async def ecrire(self, session: str, destinataire: str, en_cours: bool) -> None:
        """« En train d'écrire… » (règles 23 à 25)."""
        chemin = "/api/startTyping" if en_cours else "/api/stopTyping"
        await self._appel("POST", chemin, json={"session": session, "chatId": destinataire})

    async def presence(self, session: str, en_ligne: bool) -> None:
        """En ligne seulement autour des envois (règle 26)."""
        await self._appel(
            "POST",
            f"/api/{quote(session, safe='')}/presence",
            json={"presence": "online" if en_ligne else "offline"},
        )

    async def limites(self, session: str) -> Limites | None:
        """Plafonnement (messageCapping) et blocage des nouveaux contacts (reachoutTimelock)."""
        nom = quote(session, safe="")
        capping = self._json(
            await self._appel("GET", f"/api/sessions/{nom}/capping", accepter_404=True)
        )
        verrou = self._json(
            await self._appel("GET", f"/api/sessions/{nom}/timelock", accepter_404=True)
        )
        return lire_limites({"messageCapping": capping, "reachoutTimelock": verrou})

    # --- Propres au mode QR -------------------------------------------------------------------

    @staticmethod
    def _config(cle_hmac: str, metadonnees: dict[str, str], url_webhook: str) -> dict[str, Any]:
        return {
            "metadata": metadonnees,
            "webhooks": [
                {
                    "url": url_webhook,
                    "events": EVENEMENTS,
                    "hmac": {"key": cle_hmac},
                    "retries": {"policy": "exponential", "delaySeconds": 2, "attempts": 6},
                }
            ],
        }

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
                "config": self._config(self.cle_hmac, metadonnees, url_webhook),
            },
        )

    async def actualiser_webhook(
        self, session: str, metadonnees: dict[str, str], url_webhook: str
    ) -> bool:
        """Remet la configuration du webhook à jour (événements ajoutés depuis). WAHA redémarre
        la session : à faire seulement lors d'une reconnexion. False si elle n'existe pas."""
        if not self.cle_hmac:
            raise EchecWaha("clé HMAC des webhooks absente")
        reponse = await self._appel(
            "PUT",
            f"/api/sessions/{quote(session, safe='')}",
            json={"config": self._config(self.cle_hmac, metadonnees, url_webhook)},
            accepter_404=True,
        )
        return reponse is not None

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

    async def supprimer(self, session: str) -> None:
        """Déconnecte l'appareil, puis efface la session et sa configuration chez WAHA."""
        await self.deconnecter(session)
        await self._appel("DELETE", f"/api/sessions/{quote(session, safe='')}", accepter_404=True)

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
