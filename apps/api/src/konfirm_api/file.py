"""File de tâches Procrastinate (schéma Postgres « taches »), partagée par l'API et le worker.

L'API dépose les tâches (webhooks reçus) et répond tout de suite ; le worker les exécute.

Trois files séparées, chacune avec ses places : un gros travail dans l'une ne fait jamais
attendre les autres.
- « reception » : ce qui doit s'afficher tout de suite (message d'un client, commande Shopify,
  réponse d'un humain à mettre en file).
- « envoi » : les envois WhatsApp, par étapes courtes (vu, en train d'écrire…, envoi).
- « fond » : le reste (import de l'historique, surveillance des numéros).
"""

import logging
import re
from typing import Any

import procrastinate
import psycopg

# Noms des tâches : ceux enregistrés par le worker (konfirm_workers.app).
INGERER_COMMANDE = "ingerer_commande"
IMPORTER_HISTORIQUE = "importer_historique"
RECEVOIR_WHATSAPP = "recevoir_whatsapp"
ENVOYER_WHATSAPP = "envoyer_whatsapp"
REPONDRE_HUMAIN = "repondre_humain"

FILE_RECEPTION = "reception"
FILE_ENVOI = "envoi"
FILE_FOND = "fond"
# La file de chaque tâche déposée par nom (l'API ne connaît pas les tâches du worker).
FILE_DE = {
    INGERER_COMMANDE: FILE_RECEPTION,
    RECEVOIR_WHATSAPP: FILE_RECEPTION,
    REPONDRE_HUMAIN: FILE_RECEPTION,
    ENVOYER_WHATSAPP: FILE_ENVOI,
    IMPORTER_HISTORIQUE: FILE_FOND,
}


async def choisir_schema(connexion: psycopg.AsyncConnection[Any]) -> None:
    # Le schéma « public » est exposé par l'API de Supabase : la file n'y vit pas.
    await connexion.execute("set search_path to taches")
    await connexion.commit()


# Procrastinate écrit les arguments des tâches dans ses journaux (« Job recevoir_whatsapp[3](…) »)
# et dans un champ « job » attaché à la ligne (que Sentry peut envoyer) : téléphones, messages des
# clients, commandes. Un filtre sur chacun de ses journaux les retire avant toute écriture
# (CLAUDE.md : jamais de téléphone complet ni de contenu dans les journaux).
_ARGUMENTS = re.compile(r"(\w+\[\d+\])\(.*\)", re.S)


class _SansArguments(logging.Filter):
    def filter(self, ligne: logging.LogRecord) -> bool:
        message = ligne.getMessage()
        masque = _ARGUMENTS.sub(r"\1(…)", message)
        if masque != message:
            ligne.msg, ligne.args = masque, ()
        for cle in ("job", "call_string", "task_kwargs"):
            if cle in ligne.__dict__:
                ligne.__dict__[cle] = "…"
        return True


_FILTRE = _SansArguments()


def _de_procrastinate(nom: str) -> bool:
    return nom == "procrastinate" or nom.startswith("procrastinate.")


def masquer_arguments_des_taches() -> None:
    """Sur tous les journaux de Procrastinate : ceux qui existent déjà, et ceux qu'il crée plus
    tard (le worker crée « procrastinate.worker.<nom> » au démarrage, après l'import de l'app)."""
    base = logging.getLoggerClass()
    if not getattr(base, "masque_les_taches", False):

        class _Journal(base):  # type: ignore[valid-type, misc]
            masque_les_taches = True

            def __init__(self, name: str, level: int = logging.NOTSET) -> None:
                super().__init__(name, level)
                if _de_procrastinate(name):
                    self.addFilter(_FILTRE)

        logging.setLoggerClass(_Journal)
    noms = [n for n in logging.root.manager.loggerDict if _de_procrastinate(n)]
    for nom in {"procrastinate", *noms}:
        journal = logging.getLogger(nom)
        if _FILTRE not in journal.filters:
            journal.addFilter(_FILTRE)


def creer_file(url_bd: str, max_connexions: int = 4) -> procrastinate.App:
    masquer_arguments_des_taches()
    return procrastinate.App(
        connector=procrastinate.PsycopgConnector(
            conninfo=url_bd,
            configure=choisir_schema,
            min_size=1,
            max_size=max_connexions,
            # Procrastinate vérifie déjà chaque connexion avant usage (check_connection).
        )
    )
