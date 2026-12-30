"""Transcription des vocaux WhatsApp (J10). Point ouvert tranché : le plus simple.

Une seule requête HTTP au format « audio/transcriptions » d'OpenAI, que proposent aussi Groq et
d'autres : on change de fournisseur en changeant TRANSCRIPTION_URL et TRANSCRIPTION_MODELE.
Par défaut : Groq, modèle whisper-large-v3-turbo (français compris, environ 0,04 $ de l'heure).
La clé reste dans le .env du worker, jamais côté web ni dans un journal.
"""

from dataclasses import dataclass

import httpx

DELAI = httpx.Timeout(60.0, connect=5.0)


class EchecTranscription(Exception):
    """Fournisseur injoignable ou réponse inattendue (jamais de clé dans le message)."""


@dataclass(frozen=True)
class Transcription:
    texte: str
    duree_s: int


@dataclass(frozen=True)
class Transcripteur:
    http: httpx.AsyncClient
    url: str
    cle: str
    modele: str

    async def transcrire(self, contenu: bytes, type_mime: str, nom: str) -> Transcription:
        try:
            reponse = await self.http.post(
                self.url,
                headers={"Authorization": f"Bearer {self.cle}"},
                data={"model": self.modele, "language": "fr", "response_format": "verbose_json"},
                files={"file": (nom, contenu, type_mime)},
                timeout=DELAI,
            )
        except httpx.HTTPError as e:
            raise EchecTranscription(f"transcription injoignable ({type(e).__name__})") from None
        if reponse.status_code >= 400:
            raise EchecTranscription(f"transcription refusée ({reponse.status_code})")
        try:
            donnees = reponse.json()
        except ValueError:
            raise EchecTranscription("réponse de transcription illisible") from None
        texte = donnees.get("text") if isinstance(donnees, dict) else None
        if not isinstance(texte, str):
            raise EchecTranscription("texte absent de la réponse")
        duree = donnees.get("duration")
        return Transcription(texte.strip(), round(duree) if isinstance(duree, int | float) else 0)
