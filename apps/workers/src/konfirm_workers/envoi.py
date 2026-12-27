"""Garde-fou avant tout message automatique à un client (WhatsApp, relances : M4 et M6).

Chaque envoi automatique appelle peut_ecrire_automatiquement juste avant de partir. La règle est
vérifiée au moment de l'envoi, pas à la réception de la commande : un numéro mis en liste noire
après coup n'est plus jamais contacté automatiquement.
"""

from uuid import UUID

import psycopg
from psycopg.rows import DictRow

Connexion = psycopg.AsyncConnection[DictRow]


async def peut_ecrire_automatiquement(cx: Connexion, commande_id: UUID) -> bool:
    """Non si : numéro en liste noire de l'organisation, numéro invalide, client qui a écrit
    STOP, ou commande reprise en main par un humain."""
    ligne = await (
        await cx.execute(
            "select cl.telephone, cl.stop, c.reprise_en_main,"
            " exists (select 1 from liste_noire l where l.organisation_id = b.organisation_id"
            "         and l.telephone = cl.telephone) as en_liste_noire"
            " from commandes c join clients cl on cl.id = c.client_id"
            " join boutiques b on b.id = c.boutique_id where c.id = %s",
            (commande_id,),
        )
    ).fetchone()
    if ligne is None:
        return False
    return not (
        ligne["telephone"] is None
        or ligne["stop"]
        or ligne["reprise_en_main"]
        or ligne["en_liste_noire"]
    )
