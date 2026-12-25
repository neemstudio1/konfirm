"""Envoi des e-mails par Brevo. Tous les e-mails envoyés par Python passent par ici."""

import sys
from collections.abc import Mapping
from dataclasses import dataclass
from html import escape
from string import Template

import httpx

from konfirm_api.config import lire_config

URL_BREVO = "https://api.brevo.com/v3/smtp/email"


class ErreurEmail(Exception):
    pass


@dataclass(frozen=True)
class Modele:
    sujet: str
    html: str


MODELES: dict[str, Modele] = {
    "test": Modele(
        sujet="test Konfirm",
        html="<p>Bonjour $prenom,</p><p>Si tu lis ce message, les e-mails de Konfirm marchent.</p>",
    ),
    "invitation": Modele(
        sujet="Tu es invité à rejoindre $organisation sur Konfirm",
        html=(
            "<p>Bonjour,</p>"
            "<p>On t'invite à rejoindre <strong>$organisation</strong> sur Konfirm,"
            " avec le rôle <strong>$role</strong>.</p>"
            '<p><a href="$lien">Accepter l\'invitation</a></p>'
            "<p>Le lien marche une seule fois, pendant 7 jours. Connecte-toi avec l'adresse"
            " qui a reçu cet e-mail, par mot de passe ou avec Google.</p>"
            "<p>Si tu ne t'attendais pas à ce message, ignore-le.</p>"
        ),
    ),
}


def envoyer_email(modele: str, destinataire: str, variables: Mapping[str, str]) -> str:
    """Envoie un e-mail et renvoie l'identifiant donné par Brevo."""
    config = lire_config()
    if config.brevo_api_key is None or config.email_expediteur is None:
        raise ErreurEmail("BREVO_API_KEY ou EMAIL_EXPEDITEUR manque dans le fichier .env")
    if modele not in MODELES:
        raise ErreurEmail(f"Modèle d'e-mail inconnu : {modele}")

    gabarit = MODELES[modele]
    try:
        sujet = Template(gabarit.sujet).substitute(variables)
        html = Template(gabarit.html).substitute({k: escape(v) for k, v in variables.items()})
    except KeyError as e:
        raise ErreurEmail(f"Variable manquante pour le modèle {modele} : {e.args[0]}") from e

    try:
        reponse = httpx.post(
            URL_BREVO,
            headers={"api-key": config.brevo_api_key.get_secret_value()},
            json={
                "sender": {"email": config.email_expediteur, "name": config.email_expediteur_nom},
                "to": [{"email": destinataire}],
                "subject": sujet,
                "htmlContent": html,
            },
            timeout=10,
        )
    except httpx.HTTPError as e:
        raise ErreurEmail(f"Brevo est injoignable ({type(e).__name__})") from e
    if reponse.is_error:
        # Le corps de la réponse peut citer l'adresse du client : on ne garde que le code HTTP.
        raise ErreurEmail(f"Brevo a refusé l'e-mail (HTTP {reponse.status_code})")
    return str(reponse.json()["messageId"])


def envoyer_test() -> None:
    """Commande : docker compose run --rm api email-test adresse@exemple.com"""
    if len(sys.argv) != 2:
        sys.exit("Usage : email-test adresse@exemple.com")
    try:
        identifiant = envoyer_email("test", sys.argv[1], {"prenom": "toi"})
    except ErreurEmail as e:
        sys.exit(f"Échec : {e}")
    sys.stdout.write(f"E-mail accepté par Brevo : {identifiant}\n")
