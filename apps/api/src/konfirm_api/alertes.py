"""La cloche (J10) : lever et régler une alerte, depuis l'API ou le worker.

Une seule alerte ouverte par (organisation, type, objet) : si elle existe déjà, rien n'est ajouté.
Un clic dans la cloche ouvre la page de l'objet (numéro WhatsApp, conversation, commande).
Le journal d'audit garde ce que font les humains ; les alertes, ce que le système signale.
"""

import json
from collections.abc import Iterable
from typing import Any

import psycopg
from psycopg.rows import DictRow

Connexion = psycopg.AsyncConnection[DictRow]

# Gravité de chaque type d'alerte (type « urgence » de la base : urgent, important, normal).
GRAVITE: dict[str, str] = {
    "whatsapp_deconnecte": "urgent",
    "whatsapp_mauvais_numero": "urgent",
    "whatsapp_arret": "urgent",
    "whatsapp_retrait": "urgent",
    "whatsapp_repos": "important",
    "whatsapp_sans_nouveaux": "important",
    "whatsapp_passkey": "important",
    "whatsapp_envoi_incertain": "important",
    "humain_requis": "important",
    "annulations_en_serie": "important",
    "whatsapp_ralentir": "normal",
    "whatsapp_bascule": "normal",
    "whatsapp_lid_inconnu": "normal",
    "transcription_plafond": "normal",
}


async def lever(
    cx: Connexion,
    organisation_id: Any,
    type_: str,
    objet_type: str | None = None,
    objet_id: Any = None,
    details: dict[str, Any] | None = None,
) -> bool:
    """Ouvre une alerte. Si la même (type, objet) est déjà ouverte, elle compte une fois de plus
    (details.fois) et redevient non vue. True seulement pour une alerte nouvelle."""
    ligne = await (
        await cx.execute(
            "insert into alertes (organisation_id, type, objet_type, objet_id, gravite, details)"
            " values (%s, %s, %s, %s, %s, %s)"
            " on conflict (organisation_id, type,"
            "  (coalesce(objet_id, '00000000-0000-0000-0000-000000000000'::uuid)))"
            " where reglee_le is null do update set vue_le = null,"
            "  details = alertes.details || excluded.details || jsonb_build_object('fois',"
            "   coalesce((alertes.details ->> 'fois')::int, 1) + 1)"
            " returning (xmax = 0) as nouvelle",
            (
                organisation_id,
                type_,
                objet_type,
                objet_id,
                GRAVITE.get(type_, "normal"),
                json.dumps(details or {}, default=str),
            ),
        )
    ).fetchone()
    return bool(ligne and ligne["nouvelle"])


async def regler(
    cx: Connexion, organisation_id: Any, types: Iterable[str], objet_id: Any = None
) -> int:
    """Règle les alertes ouvertes de ces types (sur cet objet) : la situation est revenue."""
    resultat = await cx.execute(
        "update alertes set reglee_le = now() where organisation_id = %s and type = any(%s)"
        " and objet_id is not distinct from %s and reglee_le is null",
        (organisation_id, list(types), objet_id),
    )
    return resultat.rowcount
