"""Réglages lus dans les variables d'environnement. Les secrets sont masqués à l'affichage."""

from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_ignore_empty=True, extra="ignore")

    environnement: Literal["local", "production"] = "local"
    database_url: SecretStr | None = None
    brevo_api_key: SecretStr | None = None
    email_expediteur: str | None = None
    email_expediteur_nom: str = "Konfirm"
    sentry_dsn: SecretStr | None = None


@lru_cache
def lire_config() -> Config:
    return Config()
