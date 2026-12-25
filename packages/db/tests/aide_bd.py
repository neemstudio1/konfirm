"""Fonctions d'aide des tests de la base : comptes, jetons, organisations."""

import hashlib
import json
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from typing import Any

import psycopg


def creer_compte(
    cx: psycopg.Connection[dict[str, Any]], email: str, meta: dict[str, str] | None = None
) -> uuid.UUID:
    ligne = cx.execute(
        "insert into auth.users (email, raw_user_meta_data) values (%s, %s) returning id",
        (email, json.dumps(meta or {})),
    ).fetchone()
    assert ligne is not None
    return uuid.UUID(str(ligne["id"]))


@contextmanager
def en_tant_que(
    cx: psycopg.Connection[dict[str, Any]], uid: uuid.UUID, email: str
) -> Iterator[psycopg.Connection[dict[str, Any]]]:
    """Ouvre une transaction avec le jeton de cet utilisateur, comme l'API le fera."""
    claims = json.dumps({"sub": str(uid), "email": email, "role": "authenticated"})
    with cx.transaction():
        cx.execute("set local role authenticated")
        cx.execute("select set_config('request.jwt.claims', %s, true)", (claims,))
        yield cx


def creer_organisation(cx: psycopg.Connection[dict[str, Any]], uid: uuid.UUID, email: str) -> Any:
    with en_tant_que(cx, uid, email):
        ligne = cx.execute(
            "select technique.creer_organisation("
            "'Boutique test', 'Africa/Abidjan', 3::smallint) as id"
        ).fetchone()
    assert ligne is not None
    return ligne["id"]


def ajouter_membre(
    cx: psycopg.Connection[dict[str, Any]], org: Any, uid: uuid.UUID, role: str
) -> None:
    cx.execute(
        "insert into membres (organisation_id, utilisateur_id, role) values (%s, %s, %s)",
        (org, uid, role),
    )


def inviter(
    cx: psycopg.Connection[dict[str, Any]],
    org: Any,
    par: uuid.UUID,
    email: str,
    role: str = "confirmatrice",
    expire_dans: timedelta = timedelta(days=7),
) -> str:
    jeton = uuid.uuid4().hex
    cx.execute(
        "insert into invitations (organisation_id, email, role, jeton_hash, expire_le, cree_par) "
        "values (%s, %s, %s, %s, now() + %s, %s)",
        (org, email, role, hashlib.sha256(jeton.encode()).hexdigest(), expire_dans, par),
    )
    return hashlib.sha256(jeton.encode()).hexdigest()
