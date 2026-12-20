"""Base Postgres jetable pour les tests, avec les rôles que Supabase crée d'office."""

import os
import uuid
from collections.abc import Iterator

import psycopg
import pytest
from psycopg import conninfo, sql


@pytest.fixture
def url_bd() -> Iterator[str]:
    admin = os.environ["TEST_DATABASE_URL"]
    nom = f"test_{uuid.uuid4().hex}"
    with psycopg.connect(admin, autocommit=True) as cx:
        for role in ("anon", "authenticated"):
            if not cx.execute("select 1 from pg_roles where rolname = %s", (role,)).fetchone():
                cx.execute(sql.SQL("create role {}").format(sql.Identifier(role)))
        cx.execute(sql.SQL("create database {}").format(sql.Identifier(nom)))
        try:
            yield conninfo.make_conninfo(admin, dbname=nom)
        finally:
            cx.execute(sql.SQL("drop database {} with (force)").format(sql.Identifier(nom)))
