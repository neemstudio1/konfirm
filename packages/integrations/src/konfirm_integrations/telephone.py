"""Numéros de téléphone : format E.164 (+2250712345678) et masquage pour les journaux."""

from collections.abc import Iterable

import phonenumbers


def normaliser(brut: str | None, pays: Iterable[str] = ()) -> str | None:
    """Le numéro au format E.164, ou None s'il n'est pas valide.

    Un numéro écrit avec son indicatif (+225… ou 00225…) est lu tel quel. Sinon, on l'essaie
    dans chaque pays donné, dans l'ordre (codes ISO : CI, SN…), et le premier valide gagne.
    """
    if not brut or not brut.strip():
        return None
    texte = brut.strip()
    if texte.startswith("00"):
        texte = "+" + texte[2:]
    essais: list[str | None] = [None] if texte.startswith("+") else list(pays)
    for region in essais:
        try:
            numero = phonenumbers.parse(texte, region)
        except phonenumbers.NumberParseException:
            continue
        if phonenumbers.is_valid_number(numero):
            return phonenumbers.format_number(numero, phonenumbers.PhoneNumberFormat.E164)
    return None


def masquer(numero: str | None) -> str:
    """Pour les journaux : jamais le numéro complet (+225 07 •• •• 12)."""
    if not numero:
        return "aucun"
    chiffres = numero.strip()
    if len(chiffres) <= 6:
        return "••••"
    return f"{chiffres[:6]}••••{chiffres[-2:]}"
