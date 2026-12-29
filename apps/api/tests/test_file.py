"""Les journaux de la file ne montrent jamais les arguments des tâches (téléphones, messages)."""

import logging

import pytest
from konfirm_api.file import masquer_arguments_des_taches


def test_arguments_des_taches_masques(caplog: pytest.LogCaptureFixture) -> None:
    import procrastinate.worker  # noqa: F401 (ses journaux existent, comme dans l'API et le worker)

    masquer_arguments_des_taches()
    with caplog.at_level(logging.INFO):
        logging.getLogger("procrastinate.worker").info(
            "Job %s ended with status: %s",
            "recevoir_whatsapp[3](evenement={'from': '2250707123456@c.us', 'body': 'Oui'})",
            "Error",
            extra={"job": {"args": {"from": "2250707123456@c.us"}}},
        )
        logging.getLogger("konfirm.autre").info("garde (ceci)[1](tel)")
    lignes = [r.getMessage() for r in caplog.records]
    assert lignes[0] == "Job recevoir_whatsapp[3](…) ended with status: Error"
    assert "2250707123456" not in str(caplog.records[0].__dict__)
    assert lignes[1] == "garde (ceci)[1](tel)"  # les autres journaux ne sont pas touchés


def test_journal_cree_apres_coup_masque(caplog: pytest.LogCaptureFixture) -> None:
    # Le worker crée « procrastinate.worker.<nom> » au démarrage, après l'import de l'app.
    masquer_arguments_des_taches()
    with caplog.at_level(logging.INFO):
        logging.getLogger("procrastinate.worker").getChild("essai-tardif").info(
            "Starting job %s", "recevoir_whatsapp[4](evenement={'me': '237690000025@c.us'})"
        )
    assert caplog.records[0].getMessage() == "Starting job recevoir_whatsapp[4](…)"
