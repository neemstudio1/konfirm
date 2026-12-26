"""Jetons signés comme ceux de Supabase, et un client HTTP déjà connecté."""

import time
import uuid
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from konfirm_api.securite import VerificateurJeton

SUPABASE = "https://projet-test.supabase.co"
CLE = ec.generate_private_key(ec.SECP256R1())
CLE_AUTRE_PROJET = ec.generate_private_key(ec.SECP256R1())


class VerificateurDeTest(VerificateurJeton):
    """Comme en vrai, mais la clé publique est connue d'avance (pas d'appel au JWKS)."""

    def __init__(self) -> None:
        self.emetteur = f"{SUPABASE}/auth/v1"

    def cle(self, jeton: str) -> Any:
        if jwt.get_unverified_header(jeton).get("kid") != "cle-test":
            raise jwt.PyJWKClientError("clé inconnue")
        return CLE.public_key()


def jeton(
    uid: uuid.UUID,
    email: str,
    *,
    cle: Any = CLE,
    expire_dans: int = 3600,
    fournisseur: str = "email",
    **autres: Any,
) -> str:
    maintenant = int(time.time()) + autres.pop("decalage", 0)
    claims = {
        "sub": str(uid),
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "iss": f"{SUPABASE}/auth/v1",
        "iat": maintenant,
        "exp": maintenant + expire_dans,
        "app_metadata": {"provider": fournisseur, "providers": [fournisseur]},
        **autres,
    }
    return jwt.encode(claims, cle, algorithm="ES256", headers={"kid": "cle-test"})


class Personne:
    """Un compte Supabase et son client HTTP déjà connecté."""

    def __init__(self, client: TestClient, uid: uuid.UUID, email: str, fournisseur: str) -> None:
        self.uid, self.email, self.client = uid, email, client
        self.entetes = {"Authorization": f"Bearer {jeton(uid, email, fournisseur=fournisseur)}"}
        self.organisation: str | None = None

    def _entetes(self) -> dict[str, str]:
        if self.organisation is None:
            return self.entetes
        return {**self.entetes, "X-Organisation": self.organisation}

    def get(self, url: str, **kw: Any) -> Any:
        return self.client.get(url, headers=self._entetes(), **kw)

    def post(self, url: str, json: Any = None) -> Any:
        return self.client.post(url, headers=self._entetes(), json=json)

    def patch(self, url: str, json: Any) -> Any:
        return self.client.patch(url, headers=self._entetes(), json=json)

    def put(self, url: str, json: Any) -> Any:
        return self.client.put(url, headers=self._entetes(), json=json)

    def delete(self, url: str) -> Any:
        return self.client.delete(url, headers=self._entetes())

    def creer_organisation(self, nom: str = "Ma boutique") -> str:
        reponse = self.post("/organisations", {"nom": nom})
        assert reponse.status_code == 201, reponse.text
        self.organisation = str(reponse.json()["id"])
        return self.organisation
