"""Réglages lus dans les variables d'environnement. Les secrets sont masqués à l'affichage."""

from functools import lru_cache
from typing import Literal

from pydantic import AliasChoices, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_ignore_empty=True, extra="ignore")

    environnement: Literal["local", "production"] = "local"
    database_url: SecretStr | None = None
    brevo_api_key: SecretStr | None = None
    email_expediteur: str | None = None
    email_expediteur_nom: str = "Konfirm"
    sentry_dsn: SecretStr | None = None
    # Adresse par laquelle Internet joint l'API (ngrok en local, le serveur en production).
    url_publique_api: str = "http://localhost:8000"
    # Projet Supabase : ses clés publiques servent à vérifier les jetons de connexion.
    supabase_url: str | None = None
    # Adresse de l'interface, pour les liens dans les e-mails (invitations).
    url_web: str = "http://localhost:8080"
    # App Shopify (Partners) et clé de chiffrement des jetons des boutiques : api et worker seuls.
    shopify_client_id: str | None = None
    shopify_client_secret: SecretStr | None = None
    cle_chiffrement_jetons: SecretStr | None = None
    # À passer à true seulement quand Shopify a accordé read_all_orders à l'app (Dev Dashboard,
    # Access requests) et que la version de l'app le déclare : sinon la connexion échoue.
    shopify_toutes_commandes: bool = False
    # WAHA (WhatsApp par QR code), dans le même Docker : adresse interne, clé d'API et clé HMAC
    # des webhooks. Ses webhooks arrivent par l'adresse interne de l'API, sans tunnel.
    waha_url: str = "http://waha:3000"
    waha_api_key: SecretStr | None = None
    waha_hmac_key: SecretStr | None = None
    url_interne_api: str = "http://api:8000"
    # Interrupteur des envois WhatsApp (J09) : tant qu'il est à false, rien ne part.
    envoi_whatsapp_actif: bool = False
    # Transcription des vocaux (J10). Point ouvert tranché le 31 déc. : ElevenLabs (Scribe), clé
    # déjà disponible. En secours : « openai » (toute API au format d'OpenAI, ex. Groq).
    # Adresse et modèle par défaut selon le fournisseur (konfirm_integrations.transcription).
    # Lue sous l'un ou l'autre nom : AI_KEYS__ELEVENLABS est le nom déjà utilisé chez Konfirm.
    transcription_api_key: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices("transcription_api_key", "ai_keys__elevenlabs"),
    )
    transcription_fournisseur: Literal["elevenlabs", "openai"] = "elevenlabs"
    transcription_url: str | None = None
    transcription_modele: str | None = None
    # Dépôt des fichiers reçus (vocaux, photos) dans Supabase Storage : worker seul.
    supabase_service_role_key: SecretStr | None = None

    @field_validator("url_publique_api", "url_web", "supabase_url", "waha_url", "url_interne_api")
    @classmethod
    def _sans_barre_finale(cls, valeur: str | None) -> str | None:
        if valeur is None:
            return None
        valeur = valeur.strip().rstrip("/")
        if not valeur.startswith(("http://", "https://")):
            raise ValueError("une adresse doit commencer par http:// ou https://")
        return valeur

    def autorisations_shopify(self) -> tuple[str, ...]:
        """Autorisations demandées à la connexion d'une boutique."""
        base = ("read_orders", "read_products")
        return (*base, "read_all_orders") if self.shopify_toutes_commandes else base

    def adresse_publique(self, chemin: str) -> str:
        """Adresse complète à donner aux services extérieurs (webhooks, retour OAuth)."""
        return f"{self.url_publique_api}/{chemin.lstrip('/')}"


@lru_cache
def lire_config() -> Config:
    return Config()
