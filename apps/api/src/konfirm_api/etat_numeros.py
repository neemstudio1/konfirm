"""État d'un numéro WhatsApp tel que le voient les règles anti-blocage (J09).

Lu de la même façon par l'API (écran de santé des numéros) et par le worker (file d'envoi) :
arrêts en cours ou récents, envois faits et déjà prévus.
"""

from datetime import datetime, timedelta
from typing import Any

import psycopg
from konfirm_integrations.whatsapp import reglages as R
from konfirm_integrations.whatsapp.anti_blocage import Envoi, Numero, Restriction
from psycopg.rows import DictRow

Connexion = psycopg.AsyncConnection[DictRow]


async def etat_numero(
    cx: Connexion, n: dict[str, Any], maintenant: datetime, sauf_message: Any = None
) -> Numero:
    """Un numéro tel que le voient les règles : arrêts, envois faits et prévus."""
    restrictions = await (
        await cx.execute(
            "select type, motif, debut, fin, leve_le from restrictions_numero"
            " where numero_id = %s and (fin is null or fin > %s)",
            (n["id"], maintenant - R.FENETRE_RETRAIT - timedelta(days=1)),
        )
    ).fetchall()
    envois = await (
        await cx.execute(
            "select coalesce(m.envoye_le, f.envoyer_apres) as le,"
            # À un inconnu : le client n'avait encore jamais écrit (règles 1, 3, 14 et 17).
            " not exists (select 1 from messages p where p.conversation_id = m.conversation_id"
            "   and p.auteur = 'client' and p.cree_le < m.cree_le) as nouvelle"
            " from messages m join conversations c on c.id = m.conversation_id"
            " left join file_envoi f on f.message_id = m.id"
            " where c.numero_id = %s and m.auteur in ('agent', 'systeme')"
            " and m.id is distinct from %s"
            " and (m.envoye_le > %s or (f.id is not null and m.envoye_le is null))",
            (n["id"], sauf_message, maintenant - timedelta(hours=25)),
        )
    ).fetchall()
    return Numero(
        chauffe_depuis=n["chauffe_depuis"],
        palier=n["palier"],
        connecte_le=n["connecte_le"],
        plafond_jour=n["plafond_jour"],
        delai_min_s=n["delai_min_s"],
        delai_max_s=n["delai_max_s"],
        restrictions=[Restriction(**r) for r in restrictions],
        envois=sorted((Envoi(e["le"], e["nouvelle"]) for e in envois), key=lambda e: e.le),
    )
