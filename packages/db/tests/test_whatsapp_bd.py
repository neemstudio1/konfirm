"""Migration 0011 : numéros WhatsApp, conversations, messages (J08)."""

from typing import Any

import psycopg
import pytest
from aide_bd import ajouter_membre, creer_compte, en_tant_que
from test_commandes import boutique_avec_commande, refuse, un


def numero(bd: Any, boutique: Any, tel: str = "+2250700000099") -> dict[str, Any]:
    ligne: dict[str, Any] = bd.execute(
        "insert into numeros_whatsapp (boutique_id, libelle, numero) values (%s, 'Kola CI', %s)"
        " returning *",
        (boutique, tel),
    ).fetchone()
    return ligne


def conversation_et_message(bd: Any, x: dict[str, Any], n: dict[str, Any]) -> Any:
    conv = un(
        bd,
        "insert into conversations (client_id, numero_id, commande_id) values (%s, %s, %s)"
        " returning id",
        (x["client"], n["id"], x["commande"]),
    )
    bd.execute(
        "insert into messages (conversation_id, auteur, contenu, cle_idempotence)"
        " values (%s, 'client', 'Je confirme', %s)",
        (conv, f"waha:{n['session_waha']}:1"),
    )
    return conv


def test_valeurs_par_defaut_du_pdf_anti_blocage(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    n = numero(bd, x["boutique"])
    assert (n["statut"], n["mode"], n["plafond_jour"], n["delai_min_s"], n["delai_max_s"]) == (
        "en_attente",
        "qr",
        300,
        45,
        120,
    )
    assert n["montee_en_charge_jour"] == 1 and n["sante"] == 100
    # nom de session tiré par la base, unique
    assert n["session_waha"].startswith("k") and len(n["session_waha"]) == 33
    assert numero(bd, x["boutique"], "+2250700000098")["session_waha"] != n["session_waha"]
    # un numéro par boutique ; E.164 ; délais cohérents (5 s au moins)
    refuse(bd, "insert into numeros_whatsapp (boutique_id, libelle, numero) values (%s, 'a', %s)",
           (x["boutique"], n["numero"]))  # fmt: skip
    refuse(bd, "insert into numeros_whatsapp (boutique_id, libelle, numero)"
               " values (%s, 'a', '0700')", (x["boutique"],))  # fmt: skip
    refuse(bd, "update numeros_whatsapp set delai_min_s = 2 where id = %s", (n["id"],))
    refuse(bd, "update numeros_whatsapp set delai_max_s = 10 where id = %s", (n["id"],))


def test_numero_supprime_garde_ses_conversations_et_se_rajoute(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    n = numero(bd, x["boutique"])
    conv = conversation_et_message(bd, x, n)
    # « supprimé » va toujours avec sa date, et inversement (0015)
    refuse(bd, "update numeros_whatsapp set statut = 'supprime' where id = %s", (n["id"],))
    refuse(bd, "update numeros_whatsapp set supprime_le = now() where id = %s", (n["id"],))
    bd.execute(
        "update numeros_whatsapp set statut = 'supprime', supprime_le = now() where id = %s",
        (n["id"],),
    )
    # ses conversations restent ; le même numéro se rajoute, une seule fois actif
    assert un(bd, "select numero_id as id from conversations where id = %s", (conv,)) == n["id"]
    nouveau = numero(bd, x["boutique"])
    assert nouveau["id"] != n["id"]
    refuse(bd, "insert into numeros_whatsapp (boutique_id, libelle, numero) values (%s, 'a', %s)",
           (x["boutique"], n["numero"]))  # fmt: skip


def test_wa_lid_unique_par_boutique_et_jamais_un_telephone(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    bd.execute("update clients set wa_lid = '123456789@lid' where id = %s", (x["client"],))
    refuse(bd, "insert into clients (boutique_id, telephone, wa_lid)"
               " values (%s, '+2250700000013', '123456789@lid')", (x["boutique"],))  # fmt: skip
    refuse(bd, "update clients set wa_lid = '2250700000012@c.us' where id = %s", (x["client"],))


def test_conversation_dans_une_seule_boutique(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    autre = boutique_avec_commande(bd, "q@lumio.ci")
    n = numero(bd, x["boutique"])
    # le client d'une autre boutique (ou d'une autre organisation) : refusé
    refuse(bd, "insert into conversations (client_id, numero_id) values (%s, %s)",
           (autre["client"], n["id"]))  # fmt: skip
    # la commande d'un autre client : refusée
    refuse(bd, "insert into conversations (client_id, numero_id, commande_id) values (%s, %s, %s)",
           (x["client"], n["id"], autre["commande"]))  # fmt: skip
    conversation_et_message(bd, x, n)
    # une seule conversation par client et par numéro
    refuse(bd, "insert into conversations (client_id, numero_id) values (%s, %s)",
           (x["client"], n["id"]))  # fmt: skip
    # un message reçu deux fois : refusé par la clé d'idempotence
    conv = bd.execute("select id from conversations").fetchone()["id"]
    refuse(bd, "insert into messages (conversation_id, auteur, cle_idempotence)"
               " values (%s, 'client', %s)", (conv, f"waha:{n['session_waha']}:1"))  # fmt: skip


def test_rls_une_organisation_ne_voit_pas_l_autre(bd: Any) -> None:
    a = boutique_avec_commande(bd, "a@kola.ci")
    b = boutique_avec_commande(bd, "b@lumio.ci")
    na, nb = numero(bd, a["boutique"]), numero(bd, b["boutique"])
    conversation_et_message(bd, a, na)
    conversation_et_message(bd, b, nb)
    with en_tant_que(bd, a["uid"], a["email"]):
        assert [r["id"] for r in bd.execute("select id from numeros_whatsapp").fetchall()] == [
            na["id"]
        ]
        assert len(bd.execute("select id from conversations").fetchall()) == 1
        assert len(bd.execute("select id from messages").fetchall()) == 1
        # l'autre organisation : rien à modifier, rien à créer chez elle
        assert (
            bd.execute(
                "update numeros_whatsapp set libelle = 'x' where id = %s returning id", (nb["id"],)
            ).fetchone()
            is None
        )
    refuse_en_tant_que(
        bd, a, "insert into numeros_whatsapp (boutique_id, libelle, numero) values (%s, 'x', %s)",
        (b["boutique"], "+2250700000077"),
    )  # fmt: skip


def refuse_en_tant_que(bd: Any, x: dict[str, Any], sql: str, params: tuple[Any, ...]) -> None:
    with pytest.raises(psycopg.DatabaseError), en_tant_que(bd, x["uid"], x["email"]):
        bd.execute(sql, params)


def test_droits_le_navigateur_ne_choisit_ni_la_session_ni_l_etat_de_connexion(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    n = numero(bd, x["boutique"])
    conv = conversation_et_message(bd, x, n)
    # la session WAHA, la date de connexion et les messages ne s'écrivent pas depuis le navigateur
    refuse_en_tant_que(
        bd, x, "insert into numeros_whatsapp (boutique_id, libelle, numero, session_waha)"
        " values (%s, 'x', '+2250700000055', 'kpirate')", (x["boutique"],),
    )  # fmt: skip
    refuse_en_tant_que(bd, x, "update numeros_whatsapp set connecte_le = now()", ())
    refuse_en_tant_que(bd, x, "insert into messages (conversation_id, auteur) values (%s, 'agent')",
                       (conv,))  # fmt: skip
    for table in ("numeros_whatsapp", "conversations", "messages"):
        refuse_en_tant_que(bd, x, f"delete from {table}", ())  # noqa: S608
    # ce qui est permis au propriétaire
    with en_tant_que(bd, x["uid"], x["email"]):
        bd.execute(
            "update numeros_whatsapp set statut = 'pause', plafond_jour = 200 where id = %s",
            (n["id"],),
        )
        bd.execute("update conversations set non_lu = false where id = %s", (conv,))


def test_un_livreur_ne_voit_ni_numeros_ni_messages(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    n = numero(bd, x["boutique"])
    conversation_et_message(bd, x, n)
    livreur = creer_compte(bd, "livreur@kola.ci")
    ajouter_membre(bd, x["org"], livreur, "livreur")
    with en_tant_que(bd, livreur, "livreur@kola.ci"):
        for table in ("numeros_whatsapp", "conversations", "messages"):
            assert bd.execute(f"select count(*) as n from {table}").fetchone()["n"] == 0  # noqa: S608
