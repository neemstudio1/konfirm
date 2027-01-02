"""Sécurité de chaque requête : jeton Supabase vérifié, base lue avec les droits de l'utilisateur.

- utilisateur_courant : vérifie la signature (clés publiques du projet, ES256), l'expiration,
  l'audience et l'émetteur. Posée sur le routeur principal : toute route est protégée.
- bd : une transaction Postgres en rôle « authenticated » avec les informations du jeton,
  pour que auth.uid() et la RLS jouent. Jamais la clé service_role ici.
- membre_courant : l'organisation choisie (en-tête X-Organisation) et le rôle, lus dans
  la table membres, jamais dans le corps de la requête.
- exige_droit : refuse (403) si le rôle n'a pas le droit, selon packages/db/droits.py.
"""

import json
import logging
from collections.abc import AsyncIterator, Callable, Coroutine
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any
from uuid import UUID

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from konfirm_db.droits import Droit, Role, a_droit
from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import AsyncConnectionPool

from konfirm_api.config import lire_config

journal = logging.getLogger("konfirm.securite")

ALGORITHMES = ["ES256"]
AUDIENCE = "authenticated"
# Écart d'horloge toléré avec Supabase (un PC ou un conteneur a souvent quelques secondes d'écart).
TOLERANCE_SECONDES = 30

Connexion = AsyncConnection[DictRow]


class VerificateurJeton:
    """Vérifie un jeton avec les clés publiques (JWKS) du projet Supabase, mises en cache."""

    def __init__(self, url_supabase: str) -> None:
        self.emetteur = f"{url_supabase}/auth/v1"
        self._jwks = jwt.PyJWKClient(
            f"{self.emetteur}/.well-known/jwks.json", cache_jwk_set=True, lifespan=600
        )

    def cle(self, jeton: str) -> Any:
        return self._jwks.get_signing_key_from_jwt(jeton).key

    def verifier(self, jeton: str) -> dict[str, Any]:
        claims: dict[str, Any] = jwt.decode(
            jeton,
            self.cle(jeton),
            algorithms=ALGORITHMES,
            audience=AUDIENCE,
            issuer=self.emetteur,
            leeway=TOLERANCE_SECONDES,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
        return claims


@lru_cache
def verificateur() -> VerificateurJeton:
    url = lire_config().supabase_url
    if url is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "SUPABASE_URL n'est pas réglée")
    return VerificateurJeton(url)


@dataclass(frozen=True)
class Utilisateur:
    id: UUID
    email: str | None
    claims: dict[str, Any]


NON_CONNECTE = HTTPException(
    status.HTTP_401_UNAUTHORIZED,
    "Connexion requise",
    headers={"WWW-Authenticate": "Bearer"},
)


def utilisateur_courant(
    v: Annotated[VerificateurJeton, Depends(verificateur)],
    authorization: Annotated[str | None, Header()] = None,
) -> Utilisateur:
    if authorization is None or not authorization.lower().startswith("bearer "):
        raise NON_CONNECTE
    jeton = authorization[7:].strip()
    try:
        claims = v.verifier(jeton)
    except jwt.PyJWKClientConnectionError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Supabase est injoignable") from e
    except (jwt.PyJWTError, jwt.PyJWKClientError) as e:
        # Ni le jeton ni la raison précise dans la réponse : rien à apprendre pour un attaquant.
        # Dans le journal du serveur : le type d'erreur et l'algorithme annoncé, jamais le jeton.
        try:
            alg = jwt.get_unverified_header(jeton).get("alg")
        except jwt.PyJWTError:
            alg = "illisible"
        journal.warning("jeton refusé : %s (algorithme %s)", type(e).__name__, alg)
        raise NON_CONNECTE from e
    try:
        uid = UUID(str(claims["sub"]))
    except ValueError as e:
        raise NON_CONNECTE from e
    return Utilisateur(id=uid, email=claims.get("email"), claims=claims)


# --- Base de données -----------------------------------------------------


def pool_bd(request: Request) -> AsyncConnectionPool[Connexion]:
    pool: AsyncConnectionPool[Connexion] | None = getattr(request.app.state, "pool", None)
    if pool is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Base de données non configurée")
    return pool


def creer_pool(url: str) -> AsyncConnectionPool[Connexion]:
    return AsyncConnectionPool(
        url,
        min_size=1,
        # Supabase n'accepte que 15 connexions, tous services confondus (voir konfirm_workers.bd).
        max_size=4,
        open=False,
        connection_class=AsyncConnection[DictRow],
        kwargs={"row_factory": dict_row},
        # Après une coupure réseau (PC en veille), une connexion morte est remplacée au lieu de
        # renvoyer une erreur 500.
        check=AsyncConnectionPool.check_connection,
    )


async def bd(
    utilisateur: Annotated[Utilisateur, Depends(utilisateur_courant)],
    pool: Annotated[AsyncConnectionPool[Connexion], Depends(pool_bd)],
) -> AsyncIterator[Connexion]:
    """Une transaction au nom de l'utilisateur : la RLS de Postgres s'applique."""
    async with pool.connection() as cx, cx.transaction():
        await cx.execute("set local role authenticated")
        await cx.execute(
            "select set_config('request.jwt.claims', %s, true)", (json.dumps(utilisateur.claims),)
        )
        yield cx


# --- Organisation et droits ------------------------------------------------


@dataclass(frozen=True)
class Membre:
    id: UUID
    organisation_id: UUID
    utilisateur_id: UUID
    role: Role


async def membre_courant(
    utilisateur: Annotated[Utilisateur, Depends(utilisateur_courant)],
    cx: Annotated[Connexion, Depends(bd)],
    x_organisation: Annotated[UUID | None, Header()] = None,
) -> Membre:
    if x_organisation is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "En-tête X-Organisation manquant")
    ligne = await (
        await cx.execute(
            "select id, role::text as role from membres"
            " where organisation_id = %s and utilisateur_id = %s and actif",
            (x_organisation, utilisateur.id),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Tu n'es pas membre de cette organisation")
    return Membre(
        id=ligne["id"],
        organisation_id=x_organisation,
        utilisateur_id=utilisateur.id,
        role=Role(ligne["role"]),
    )


def exige_droit(droit: Droit) -> Callable[..., Coroutine[Any, Any, Membre]]:
    """Dépendance : le membre courant, s'il a ce droit ; sinon 403."""

    async def verifier(membre: Annotated[Membre, Depends(membre_courant)]) -> Membre:
        if not a_droit(membre.role, droit):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Ton rôle ne permet pas cette action")
        return membre

    return verifier


async def journaliser(
    cx: Connexion,
    membre: Membre,
    action: str,
    objet_type: str,
    objet_id: UUID | None,
    avant: dict[str, Any] | None = None,
    apres: dict[str, Any] | None = None,
) -> None:
    """Écrit une ligne du journal d'audit au nom de l'utilisateur, dans la même transaction."""
    await cx.execute(
        "select technique.journaliser(%s, %s, %s, %s, %s, %s)",
        (
            membre.organisation_id,
            action,
            objet_type,
            objet_id,
            json.dumps(avant, default=str) if avant is not None else None,
            json.dumps(apres, default=str) if apres is not None else None,
        ),
    )
