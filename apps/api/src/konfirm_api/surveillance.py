"""Sentry : actif seulement en production, sans données personnelles."""

from importlib.metadata import version

import sentry_sdk

from konfirm_api.config import Config


def demarrer_sentry(service: str, config: Config) -> bool:
    if config.environnement != "production" or config.sentry_dsn is None:
        return False
    sentry_sdk.init(
        dsn=config.sentry_dsn.get_secret_value(),
        environment=config.environnement,
        release=f"konfirm@{version('konfirm-api')}",
        # Par défaut, Sentry collecte tout. Or ces données contiennent des téléphones,
        # des adresses et des messages de clients : on ne garde que l'erreur elle-même.
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "graphql": {"document": False, "variables": False},
            "gen_ai": {"inputs": False, "outputs": False},
            "database_query_data": False,
            "queues": False,
            "stack_frame_variables": False,
        },
    )
    sentry_sdk.set_tag("service", service)
    return True
