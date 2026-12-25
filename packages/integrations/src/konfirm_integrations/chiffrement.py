"""Chiffrement des jetons rangés en base (CLE_CHIFFREMENT_JETONS).

Fernet : AES-128 en mode CBC avec signature HMAC-SHA256 ; un jeton modifié est refusé.
La clé fait 32 octets encodés en base64 « url » (44 caractères). Elle ne change plus une fois
des jetons enregistrés : avec une autre clé, ils deviennent illisibles.
"""

import hashlib
import hmac

from cryptography.fernet import Fernet, InvalidToken


class CleInvalide(ValueError):
    """La clé n'a pas le bon format. Le message ne contient jamais la clé."""


class JetonIllisible(ValueError):
    """Le texte chiffré a été modifié, ou il a été chiffré avec une autre clé."""


class Coffre:
    def __init__(self, cle: str) -> None:
        try:
            self._fernet = Fernet(cle.strip().encode())
        except (ValueError, TypeError):
            raise CleInvalide(
                "CLE_CHIFFREMENT_JETONS doit faire 32 octets en base64 (44 caractères)"
            ) from None
        # Clé à part pour signer (le state OAuth), tirée de la même clé : jamais la clé elle-même.
        self._cle_signature = hmac.new(
            cle.strip().encode(), b"konfirm-signature", "sha256"
        ).digest()

    def chiffrer(self, texte: str) -> str:
        return self._fernet.encrypt(texte.encode()).decode()

    def dechiffrer(self, chiffre: str) -> str:
        try:
            return self._fernet.decrypt(chiffre.encode()).decode()
        except InvalidToken:
            raise JetonIllisible("jeton chiffré illisible") from None

    def signer(self, donnees: bytes) -> bytes:
        return hmac.new(self._cle_signature, donnees, hashlib.sha256).digest()
