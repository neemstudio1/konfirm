"""Base Postgres jetable pour les tests, avec ce que Supabase crée d'office (rôles, schéma auth)."""

import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from psycopg import conninfo, sql

SUPABASE_SIMULE = (Path(__file__).parent / "packages/db/tests/supabase_simule.sql").read_text(
    encoding="utf-8"
)


@pytest.fixture
def url_bd() -> Iterator[str]:
    admin = os.environ["TEST_DATABASE_URL"]
    nom = f"test_{uuid.uuid4().hex}"
    with psycopg.connect(admin, autocommit=True) as cx:
        for role in ("anon", "authenticated", "service_role"):
            if not cx.execute("select 1 from pg_roles where rolname = %s", (role,)).fetchone():
                cx.execute(sql.SQL("create role {}").format(sql.Identifier(role)))
        cx.execute(sql.SQL("create database {}").format(sql.Identifier(nom)))
        url = conninfo.make_conninfo(admin, dbname=nom)
        with psycopg.connect(url, autocommit=True) as base:
            base.execute(SUPABASE_SIMULE)
        try:
            yield url
        finally:
            cx.execute(sql.SQL("drop database {} with (force)").format(sql.Identifier(nom)))
