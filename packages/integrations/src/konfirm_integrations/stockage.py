"""Supabase Storage : dépôt des fichiers reçus (vocaux, photos) dans un seau privé.

Appelé par le worker seulement, avec la clé service_role : jamais par une route utilisateur ni
par le navigateur.
"""

from dataclasses import dataclass
from urllib.parse import quote

import httpx


class EchecStockage(Exception):
    """Dépôt refusé ou Storage injoignable (jamais de clé dans le message)."""


@dataclass(frozen=True)
class Stockage:
    http: httpx.AsyncClient
    url_supabase: str
    cle_service: str
    seau: str = "whatsapp"

    async def deposer(self, chemin: str, contenu: bytes, type_mime: str) -> str:
        """Dépose (ou remplace) le fichier ; renvoie son chemin dans le seau."""
        adresse = f"{self.url_supabase.rstrip('/')}/storage/v1/object/{self.seau}/{quote(chemin)}"
        try:
            reponse = await self.http.post(
                adresse,
                content=contenu,
                headers={
                    "Authorization": f"Bearer {self.cle_service}",
                    "apikey": self.cle_service,
                    "Content-Type": type_mime,
                    "x-upsert": "true",
                },
                timeout=30.0,
            )
        except httpx.HTTPError as e:
            raise EchecStockage(f"Storage injoignable ({type(e).__name__})") from None
        if reponse.status_code >= 400:
            raise EchecStockage(f"Storage a répondu {reponse.status_code}")
        return chemin
