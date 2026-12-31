"""Transcription des vocaux WhatsApp (J10). Point ouvert tranché le 31 déc. : ElevenLabs.

Fournisseur par défaut : ElevenLabs, API « Speech to Text » (modèle Scribe), clé déjà disponible
chez Konfirm ; ElevenLabs est aussi prévu pour la voix des appels (phase 2).
Possible en secours : toute API au format « audio/transcriptions » d'OpenAI (OpenAI, Groq…).
La clé reste dans le .env du worker, jamais côté web ni dans un journal.
"""

from dataclasses import dataclass
from typing import Any, Literal

import httpx

DELAI = httpx.Timeout(60.0, connect=5.0)

Fournisseur = Literal["elevenlabs", "openai"]
# Adresse et modèle par défaut de chaque fournisseur (modifiables dans le .env).
DEFAUTS: dict[str, tuple[str, str]] = {
    "elevenlabs": ("https://api.elevenlabs.io/v1/speech-to-text", "scribe_v2"),
    "openai": ("https://api.groq.com/openai/v1/audio/transcriptions", "whisper-large-v3-turbo"),
}


class EchecTranscription(Exception):
    """Fournisseur injoignable ou réponse inattendue (jamais de clé dans le message)."""


@dataclass(frozen=True)
class Transcription:
    texte: str
    duree_s: int


def _duree(donnees: dict[str, Any]) -> int:
    """Durée du vocal : champ du fournisseur, sinon la fin du dernier mot."""
    for cle in ("audio_duration_secs", "duration"):
        valeur = donnees.get(cle)
        if isinstance(valeur, int | float):
            return round(valeur)
    fins = [
        m["end"]
        for m in donnees.get("words") or []
        if isinstance(m, dict) and isinstance(m.get("end"), int | float)
    ]
    return round(max(fins)) if fins else 0


@dataclass(frozen=True)
class Transcripteur:
    http: httpx.AsyncClient
    url: str
    cle: str
    modele: str
    fournisseur: Fournisseur = "elevenlabs"

    @classmethod
    def regle(
        cls,
        http: httpx.AsyncClient,
        cle: str,
        fournisseur: Fournisseur = "elevenlabs",
        url: str | None = None,
        modele: str | None = None,
    ) -> "Transcripteur":
        url_defaut, modele_defaut = DEFAUTS[fournisseur]
        return cls(http, url or url_defaut, cle, modele or modele_defaut, fournisseur)

    async def transcrire(self, contenu: bytes, type_mime: str, nom: str) -> Transcription:
        if self.fournisseur == "elevenlabs":
            entetes = {"xi-api-key": self.cle}
            champs = {"model_id": self.modele, "language_code": "fr", "tag_audio_events": "false"}
        else:
            entetes = {"Authorization": f"Bearer {self.cle}"}
            champs = {"model": self.modele, "language": "fr", "response_format": "verbose_json"}
        try:
            reponse = await self.http.post(
                self.url,
                headers=entetes,
                data=champs,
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
        return Transcription(texte.strip(), _duree(donnees))
