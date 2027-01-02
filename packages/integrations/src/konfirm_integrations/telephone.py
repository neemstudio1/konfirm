"""Numéros de téléphone : format E.164 (+2250712345678) et masquage pour les journaux."""

from collections.abc import Iterable

import phonenumbers


def normaliser(brut: str | None, pays: Iterable[str] = ()) -> str | None:
    """Le numéro au format E.164, ou None s'il n'est pas valide.

    Un numéro écrit avec son indicatif (+225… ou 00225…) est lu tel quel. Sinon, on l'essaie
    dans chaque pays donné, dans l'ordre (codes ISO : CI, SN…), et le premier valide gagne.
    Enfin, un numéro écrit avec son indicatif mais sans « + » (2250707123456) est accepté : on
    ajoute le « + » nous-mêmes.
    """
    if not brut or not brut.strip():
        return None
    texte = brut.strip()
    if texte.startswith("00"):
        texte = "+" + texte[2:]
    essais: list[str | None] = [None] if texte.startswith("+") else list(pays)
    chiffres = "".join(c for c in texte if c.isdigit())
    if not texte.startswith("+") and chiffres and chiffres[0] != "0":
        essais.append("+")  # dernier essai : l'indicatif était là, sans le « + »
    for region in essais:
        if region == "+":
            texte, region = "+" + chiffres, None
        try:
            numero = phonenumbers.parse(texte, region)
        except phonenumbers.NumberParseException:
            continue
        if phonenumbers.is_valid_number(numero):
            return phonenumbers.format_number(numero, phonenumbers.PhoneNumberFormat.E164)
    return None


# Bénin : depuis le 30 nov. 2024, un numéro a 10 chiffres, « 01 » devant l'ancien numéro à 8
# chiffres. WhatsApp désigne encore les comptes par l'ancien numéro (229 57 00 00 31) : on
# traduit dans les deux sens, pour que le même téléphone soit reconnu partout.
_BENIN, _BENIN_NOUVEAU = "+229", "+22901"


def depuis_whatsapp(telephone: str) -> str:
    """Le numéro d'aujourd'hui pour un identifiant WhatsApp (+22957000031 → +2290157000031)."""
    if telephone.startswith(_BENIN) and len(telephone) == len(_BENIN) + 8:
        return _BENIN_NOUVEAU + telephone[len(_BENIN) :]
    return telephone


def pour_whatsapp(telephone: str) -> str:
    """Les chiffres de l'adresse WhatsApp (…@c.us) d'un numéro E.164."""
    if telephone.startswith(_BENIN_NOUVEAU) and len(telephone) == len(_BENIN_NOUVEAU) + 8:
        return _BENIN[1:] + telephone[len(_BENIN_NOUVEAU) :]
    return telephone.lstrip("+")


def masquer(numero: str | None) -> str:
    """Pour les journaux : jamais le numéro complet (+225 07 •• •• 12)."""
    if not numero:
        return "aucun"
    chiffres = numero.strip()
    if len(chiffres) <= 6:
        return "••••"
    return f"{chiffres[:6]}••••{chiffres[-2:]}"
