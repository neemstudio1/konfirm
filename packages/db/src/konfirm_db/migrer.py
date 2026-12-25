"""Applique les migrations SQL, dans l'ordre, une transaction par fichier."""

import hashlib
import os
import re
import sys
from pathlib import Path
from typing import LiteralString, cast

import psycopg
import psycopg.conninfo

DOSSIER = Path(__file__).parent / "migrations"
VERROU = 7_410_001


class ErreurMigration(Exception):
    pass


def empreinte(sql: str) -> str:
    return hashlib.sha256(sql.encode()).hexdigest()


def migrer(url: str, dossier: Path = DOSSIER) -> list[str]:
    """Applique ce qui manque et renvoie les noms des migrations appliquées."""
    appliquees: list[str] = []
    with psycopg.connect(url, autocommit=True) as cx:
        with cx.transaction():
            cx.execute("select pg_advisory_xact_lock(%s)", (VERROU,))
            cx.execute("create schema if not exists technique")
            cx.execute(
                "create table if not exists technique.migrations ("
                "nom text primary key, empreinte text not null, "
                "appliquee_le timestamptz not null default now())"
            )
        for fichier in sorted(dossier.glob("[0-9][0-9][0-9][0-9]_*.sql")):
            sql = fichier.read_text(encoding="utf-8")
            with cx.transaction():
                cx.execute("select pg_advisory_xact_lock(%s)", (VERROU,))
                deja = cx.execute(
                    "select empreinte from technique.migrations where nom = %s", (fichier.name,)
                ).fetchone()
                if deja is not None:
                    if deja[0] != empreinte(sql):
                        raise ErreurMigration(
                            f"{fichier.name} a changé après avoir été appliquée. "
                            "Écris une nouvelle migration au lieu de modifier celle-ci."
                        )
                    continue
                # Le SQL vient des fichiers du dépôt, jamais d'un utilisateur.
                cx.execute(cast(LiteralString, sql))  # type: ignore[redundant-cast]
                cx.execute(
                    "insert into technique.migrations (nom, empreinte) values (%s, %s)",
                    (fichier.name, empreinte(sql)),
                )
            appliquees.append(fichier.name)
    return appliquees


def masquer(texte: str, url: str) -> str:
    """Retire de texte l'adresse de la base et tout mot de passe qu'elle contient."""
    texte = texte.replace(url, "<adresse masquée>")
    try:
        mot_de_passe = psycopg.conninfo.conninfo_to_dict(url).get("password")
    except psycopg.Error:
        mot_de_passe = None
    if mot_de_passe:
        texte = texte.replace(str(mot_de_passe), "••••")
    return re.sub(r"\w+(\+\w+)?:/*[^\s\"']*@[^\s\"']+", "<adresse masquée>", texte)


def principal() -> None:
    """Commande : docker compose run --rm api migrer"""
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL manque dans le fichier .env")
    if not url.startswith(("postgresql://", "postgres://")):
        sys.exit(
            "DATABASE_URL doit commencer par postgresql:// (Supabase > Connect > Session pooler)"
        )
    try:
        appliquees = migrer(url)
    except ErreurMigration as e:
        sys.exit(f"Migration arrêtée : {e}")
    except psycopg.Error as e:
        # Le message de psycopg peut recopier l'adresse, mot de passe compris : on le masque.
        sys.exit(f"Migration arrêtée : {masquer(str(e), url)}")
    sys.stdout.write("".join(f"Appliquée : {nom}\n" for nom in appliquees) or "Base déjà à jour.\n")
