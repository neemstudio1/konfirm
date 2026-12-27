"""Migration 0010 : historique des statuts, notes, commandes saisies à la main (J07)."""

from typing import Any

from aide_bd import ajouter_membre, creer_compte, en_tant_que
from test_commandes import boutique_avec_commande, refuse, un


def historique(bd: Any, commande: Any) -> list[dict[str, Any]]:
    return bd.execute(
        "select ancien::text, nouveau::text, motif, par::text, membre_id"
        " from historique_statuts where commande_id = %s order by cree_le, id",
        (commande,),
    ).fetchall()


def test_chaque_changement_de_statut_est_trace_avec_son_auteur(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    # la commande reçue de Shopify (worker, sans utilisateur) : créée par import
    assert historique(bd, x["commande"]) == [
        {"ancien": None, "nouveau": "nouvelle", "motif": None, "par": "import", "membre_id": None}
    ]
    membre = bd.execute("select id from membres where utilisateur_id = %s", (x["uid"],)).fetchone()[
        "id"
    ]
    with en_tant_que(bd, x["uid"], x["email"]):
        bd.execute(
            "update commandes set statut = 'annulee', motif = 'prix' where id = %s",
            (x["commande"],),
        )
        bd.execute("update commandes set ville = 'Bouaké' where id = %s", (x["commande"],))
    # l'agent IA (M5) pose son nom pour la transaction
    with bd.transaction():
        bd.execute("select set_config('konfirm.par', 'agent', true)")
        bd.execute("update commandes set statut = 'confirmee' where id = %s", (x["commande"],))
    h = historique(bd, x["commande"])
    assert [(r["ancien"], r["nouveau"], r["par"]) for r in h] == [
        (None, "nouvelle", "import"),
        ("nouvelle", "annulee", "humain"),
        ("annulee", "confirmee", "agent"),
    ]  # la ville changée n'écrit rien
    assert h[1]["motif"] == "prix" and h[1]["membre_id"] == membre and h[2]["membre_id"] is None


def test_une_commande_ne_se_supprime_jamais(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    with en_tant_que(bd, x["uid"], x["email"]):  # même le propriétaire
        for table in ("commandes", "historique_statuts", "notes_commande"):
            refuse(bd, f"delete from {table}")  # noqa: S608
        refuse(bd, "update historique_statuts set nouveau = 'livree'")
        refuse(bd, "update notes_commande set texte = 'autre'")
        # l'historique ne s'écrit pas à la main
        refuse(
            bd,
            "insert into historique_statuts (commande_id, nouveau, par) values (%s, 'livree',"
            " 'humain')",
            (x["commande"],),
        )


def test_une_note_est_signee_par_le_membre_connecte(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    autre = creer_compte(bd, "conf@exemple.com")
    ajouter_membre(bd, x["org"], autre, "confirmatrice")
    with en_tant_que(bd, autre, "conf@exemple.com"):
        bd.execute(
            "insert into notes_commande (commande_id, texte) values (%s, 'Livrer après 18 h')",
            (x["commande"],),
        )
        refuse(
            bd,
            "insert into notes_commande (commande_id, texte) values (%s, '   ')",
            (x["commande"],),
        )
    note = bd.execute(
        "select n.texte, m.utilisateur_id from notes_commande n"
        " join membres m on m.id = n.auteur_id"
    ).fetchone()
    assert note == {"texte": "Livrer après 18 h", "utilisateur_id": autre}


def test_droits_sur_les_notes_et_l_historique(bd: Any) -> None:
    a = boutique_avec_commande(bd, "a@exemple.com")
    b = boutique_avec_commande(bd, "b@exemple.com")
    media = creer_compte(bd, "media@exemple.com")
    ajouter_membre(bd, a["org"], media, "media_buyer")
    livreur = creer_compte(bd, "livreur@exemple.com")
    ajouter_membre(bd, a["org"], livreur, "livreur")
    with en_tant_que(bd, a["uid"], a["email"]):
        bd.execute(
            "insert into notes_commande (commande_id, texte) values (%s, 'ok')", (a["commande"],)
        )
        # rien chez B, ni à lire ni à écrire
        assert len(bd.execute("select 1 from historique_statuts").fetchall()) == 1
        refuse(
            bd,
            "insert into notes_commande (commande_id, texte) values (%s, 'x')",
            (b["commande"],),
        )
    with en_tant_que(bd, media, "media@exemple.com"):  # lit, mais ne traite pas
        assert len(bd.execute("select 1 from notes_commande").fetchall()) == 1
        refuse(
            bd,
            "insert into notes_commande (commande_id, texte) values (%s, 'x')",
            (a["commande"],),
        )
    with en_tant_que(bd, livreur, "livreur@exemple.com"):
        assert bd.execute("select 1 from notes_commande").fetchall() == []
        assert bd.execute("select 1 from historique_statuts").fetchall() == []


def test_commande_saisie_a_la_main(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    produit = bd.execute(
        "select produit_id from commandes where id = %s", (x["commande"],)
    ).fetchone()["produit_id"]
    with en_tant_que(bd, x["uid"], x["email"]):
        client = un(
            bd,
            "insert into clients (boutique_id, telephone, nom) values (%s, '+2250700000077',"
            " 'Awa') returning id",
            (x["boutique"],),
        )
        manuelle = un(
            bd,
            "insert into commandes (boutique_id, origine, produit_id, client_id, montant,"
            " recue_le) values (%s, 'manuelle', %s, %s, 9000, now()) returning id",
            (x["boutique"], produit, client),
        )
        # depuis le navigateur, on ne fabrique pas une commande « Shopify »
        refuse(
            bd,
            "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant,"
            " recue_le) values (%s, '999', %s, %s, 9000, now())",
            (x["boutique"], produit, client),
        )
    assert historique(bd, manuelle)[0]["par"] == "humain"
    # une commande Shopify a toujours son numéro Shopify, une manuelle n'en a jamais
    refuse(bd, "update commandes set shopify_id = null where id = %s", (x["commande"],))
    refuse(bd, "update commandes set shopify_id = '1' where id = %s", (manuelle,))
