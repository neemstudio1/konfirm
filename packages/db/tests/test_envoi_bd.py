"""Migration 0012 : file d'envoi, modèles de messages, arrêts des numéros (J09)."""

from typing import Any

from aide_bd import ajouter_membre, creer_compte, en_tant_que
from test_commandes import boutique_avec_commande, refuse, un
from test_whatsapp_bd import conversation_et_message, numero, refuse_en_tant_que


def envoi_en_file(bd: Any, x: dict[str, Any]) -> dict[str, Any]:
    """Un numéro, une conversation, un message en file, un modèle et un arrêt."""
    n = numero(bd, x["boutique"])
    conv = conversation_et_message(bd, x, n)
    message = un(
        bd,
        "insert into messages (conversation_id, auteur, contenu, statut_envoi, cle_idempotence)"
        " values (%s, 'agent', 'Tu confirmes ?', 'en_file', %s) returning id",
        (conv, f"envoi:premier_contact:-:{n['id']}"),
    )
    bd.execute("insert into file_envoi (message_id, envoyer_apres) values (%s, now())", (message,))
    bd.execute(
        "insert into modeles_message (organisation_id, usage, texte)"
        " values (%s, 'premier_contact', 'Bonjour, ta commande est reçue. Tu confirmes ?')",
        (x["org"],),
    )
    restriction = un(
        bd,
        "insert into restrictions_numero (numero_id, type, motif, fin)"
        " values (%s, 'ralentir', 'regle_46', now() + interval '24 hours') returning id",
        (n["id"],),
    )
    return {"numero": n, "message": message, "restriction": restriction}


def test_contraintes(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    e = envoi_en_file(bd, x)
    n = e["numero"]
    assert (n["palier"], n["chauffe_depuis"], n["palier_le"]) == (0, None, None)
    # une seule ligne de file par message
    refuse(bd, "insert into file_envoi (message_id, envoyer_apres) values (%s, now())",
           (e["message"],))  # fmt: skip
    bd.execute("update numeros_whatsapp set palier = 7 where id = %s", (n["id"],))  # 0014 : 0 à 7
    refuse(bd, "update numeros_whatsapp set palier = 8 where id = %s", (n["id"],))
    refuse(bd, "update messages set statut_envoi = 'parti' where id = %s", (e["message"],))
    bd.execute("update messages set statut_envoi = 'livre' where id = %s", (e["message"],))
    # modèles : moins de 400 caractères, jamais deux fois la même variante
    refuse(bd, "insert into modeles_message (organisation_id, usage, texte) values (%s, 'r', %s)",
           (x["org"], "a" * 400))  # fmt: skip
    refuse(bd, "insert into modeles_message (organisation_id, usage, texte)"
               " values (%s, 'premier_contact', 'Bonjour, ta commande est reçue. Tu confirmes ?')",
           (x["org"],))  # fmt: skip
    # arrêts : types connus, fin après le début
    refuse(bd, "insert into restrictions_numero (numero_id, type, motif) values (%s, 'x', 'y')",
           (n["id"],))  # fmt: skip
    refuse(bd, "insert into restrictions_numero (numero_id, type, motif, fin)"
               " values (%s, 'repos', 'regle_49', now() - interval '1 hour')",
           (n["id"],))  # fmt: skip


def test_rls_une_organisation_ne_voit_pas_l_autre(bd: Any) -> None:
    a = boutique_avec_commande(bd, "a@kola.ci")
    b = boutique_avec_commande(bd, "b@lumio.ci")
    ea, eb = envoi_en_file(bd, a), envoi_en_file(bd, b)
    with en_tant_que(bd, a["uid"], a["email"]):
        for table in ("file_envoi", "modeles_message", "restrictions_numero"):
            assert bd.execute(f"select count(*) as n from {table}").fetchone()["n"] == 1  # noqa: S608
        assert (
            bd.execute("select message_id from file_envoi").fetchone()["message_id"]
            == (ea["message"])
        )
        # lever un arrêt de l'autre organisation : rien ne bouge
        assert (
            bd.execute(
                "update restrictions_numero set leve_le = now() where id = %s returning id",
                (eb["restriction"],),
            ).fetchone()
            is None
        )


def test_droits_le_navigateur_lit_et_leve_un_arret_seulement(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    e = envoi_en_file(bd, x)
    # la file et les arrêts s'écrivent par le worker seul
    refuse_en_tant_que(bd, x, "insert into file_envoi (message_id, envoyer_apres)"
                              " values (%s, now())", (e["message"],))  # fmt: skip
    refuse_en_tant_que(bd, x, "update file_envoi set envoyer_apres = now()", ())
    refuse_en_tant_que(bd, x, "insert into restrictions_numero (numero_id, type, motif)"
                              " values (%s, 'arret', 'manuel')", (e["numero"]["id"],))  # fmt: skip
    refuse_en_tant_que(bd, x, "update restrictions_numero set fin = null", ())
    refuse_en_tant_que(bd, x, "insert into modeles_message (organisation_id, usage, texte)"
                              " values (%s, 'relance', 'Bonjour')", (x["org"],))  # fmt: skip
    refuse_en_tant_que(bd, x, "update numeros_whatsapp set palier = 5", ())
    for table in ("file_envoi", "modeles_message", "restrictions_numero"):
        refuse_en_tant_que(bd, x, f"delete from {table}", ())  # noqa: S608
    # le propriétaire lève un arrêt à la main (après vérification du numéro)
    with en_tant_que(bd, x["uid"], x["email"]):
        assert (
            bd.execute(
                "update restrictions_numero set leve_le = now() where id = %s returning id",
                (e["restriction"],),
            ).fetchone()
            is not None
        )
        assert bd.execute("select palier from numeros_whatsapp").fetchone()["palier"] == 0


def test_un_livreur_ne_voit_ni_la_file_ni_les_arrets(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    envoi_en_file(bd, x)
    livreur = creer_compte(bd, "livreur@kola.ci")
    ajouter_membre(bd, x["org"], livreur, "livreur")
    with en_tant_que(bd, livreur, "livreur@kola.ci"):
        for table in ("file_envoi", "modeles_message", "restrictions_numero"):
            assert bd.execute(f"select count(*) as n from {table}").fetchone()["n"] == 0  # noqa: S608
