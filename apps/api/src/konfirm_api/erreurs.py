"""Traduit les erreurs de la base en réponses claires, sans détail technique."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import psycopg
from fastapi import HTTPException, status
from psycopg import errors

# Codes levés par nos fonctions SQL (migration 0003).
MESSAGES_KF = {
    "KF001": (status.HTTP_401_UNAUTHORIZED, "Connexion requise"),
    "KF002": (status.HTTP_404_NOT_FOUND, "Cette invitation n'existe pas"),
    "KF003": (status.HTTP_409_CONFLICT, "Cette invitation a déjà été utilisée"),
    "KF004": (status.HTTP_410_GONE, "Cette invitation a expiré : demande-en une nouvelle"),
    "KF005": (
        status.HTTP_403_FORBIDDEN,
        "Cette invitation a été envoyée à une autre adresse : connecte-toi avec celle-ci",
    ),
    "KF006": (status.HTTP_403_FORBIDDEN, "Tu n'es pas membre de cette organisation"),
}


@asynccontextmanager
async def traduire_erreurs_bd(doublon: str = "Cet élément existe déjà") -> AsyncIterator[None]:
    """À utiliser autour des écritures : les refus de la base deviennent des 4xx lisibles."""
    try:
        yield
    except errors.UniqueViolation as e:
        raise HTTPException(status.HTTP_409_CONFLICT, doublon) from e
    except (errors.CheckViolation, errors.ForeignKeyViolation, errors.NotNullViolation) as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Valeur refusée") from e
    except errors.InsufficientPrivilege as e:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Action non autorisée") from e
    except psycopg.DatabaseError as e:
        code = e.sqlstate or ""
        if code in MESSAGES_KF:
            statut, message = MESSAGES_KF[code]
            raise HTTPException(statut, message) from e
        if code == "42501":  # RLS : nouvelle ligne refusée
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Action non autorisée") from e
        raise
