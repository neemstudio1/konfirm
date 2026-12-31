"""Migration 0013 : alertes (la cloche) et relances planifiées (J10)."""

from typing import Any

from aide_bd import ajouter_membre, creer_compte, en_tant_que
from test_commandes import boutique_avec_commande, refuse, un
from test_whatsapp_bd import conversation_et_message, numero, refuse_en_tant_que


def alerte_et_relance(bd: Any, x: dict[str, Any]) -> dict[str, Any]:
    alerte = un(
        bd,
        "insert into alertes (organisation_id, type, objet_type, objet_id, gravite)"
        " values (%s, 'humain_requis', 'conversation', gen_random_uuid(), 'important')"
        " returning id",
        (x["org"],),
    )
    relance = un(
        bd,
        "insert into relances_planifiees (commande_id, type, prevue_a)"
        " values (%s, 'relance_4h', now() + interval '4 hours') returning id",
        (x["commande"],),
    )
    return {"alerte": alerte, "relance": relance}


def test_contraintes(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    e = alerte_et_relance(bd, x)
    # une seule alerte ouverte par (type, objet) ; une nouvelle une fois la première réglée
    objet = bd.execute("select objet_id from alertes").fetchone()["objet_id"]
    nouvelle = (
        "insert into alertes (organisation_id, type, objet_type, objet_id, gravite)"
        " values (%s, 'humain_requis', 'conversation', %s, 'important')"
    )
    refuse(bd, nouvelle, (x["org"], objet))
    bd.execute("update alertes set reglee_le = now() where id = %s", (e["alerte"],))
    bd.execute(nouvelle, (x["org"], objet))
    refuse(bd, "insert into alertes (organisation_id, type, gravite) values (%s, 'x', 'grave')",
           (x["org"],))  # fmt: skip
    refuse(bd, "insert into alertes (organisation_id, type, objet_type, gravite)"
               " values (%s, 'humain_requis', 'conversation', 'normal')", (x["org"],))  # fmt: skip
    # relances : jamais deux fois la même, types fixes, envoyée ou annulée mais pas les deux
    refuse(bd, "insert into relances_planifiees (commande_id, type, prevue_a)"
               " values (%s, 'relance_4h', now())", (x["commande"],))  # fmt: skip
    refuse(bd, "insert into relances_planifiees (commande_id, type, prevue_a)"
               " values (%s, 'scenario', now())", (x["commande"],))  # fmt: skip
    refuse(bd, "update relances_planifiees set envoyee_le = now(), annulee_le = now()"
               " where id = %s", (e["relance"],))  # fmt: skip
    # colonnes ajoutées
    reglages = bd.execute(
        "insert into reglages (organisation_id) values (%s) on conflict (organisation_id)"
        " do update set seuil_low = reglages.seuil_low returning transcription_minutes_jour",
        (x["org"],),
    ).fetchone()
    assert reglages["transcription_minutes_jour"] == 60
    conversation_et_message(bd, x, numero(bd, x["boutique"]))
    refuse(bd, "update messages set duree_s = -1", ())


def test_rls_une_organisation_ne_voit_pas_l_autre(bd: Any) -> None:
    a = boutique_avec_commande(bd, "a@kola.ci")
    b = boutique_avec_commande(bd, "b@lumio.ci")
    ea, eb = alerte_et_relance(bd, a), alerte_et_relance(bd, b)
    with en_tant_que(bd, a["uid"], a["email"]):
        assert [r["id"] for r in bd.execute("select id from alertes").fetchall()] == [ea["alerte"]]
        assert [r["id"] for r in bd.execute("select id from relances_planifiees").fetchall()] == [
            ea["relance"]
        ]
        assert (
            bd.execute(
                "update alertes set vue_le = now() where id = %s returning id", (eb["alerte"],)
            ).fetchone()
            is None
        )


def test_droits_le_navigateur_marque_vue_ou_reglee_seulement(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    e = alerte_et_relance(bd, x)
    refuse_en_tant_que(bd, x, "insert into alertes (organisation_id, type, gravite)"
                              " values (%s, 'x', 'normal')", (x["org"],))  # fmt: skip
    refuse_en_tant_que(bd, x, "update alertes set type = 'autre'", ())
    refuse_en_tant_que(bd, x, "insert into relances_planifiees (commande_id, type, prevue_a)"
                              " values (%s, 'report', now())", (x["commande"],))  # fmt: skip
    refuse_en_tant_que(bd, x, "update relances_planifiees set annulee_le = now()", ())
    for table in ("alertes", "relances_planifiees"):
        refuse_en_tant_que(bd, x, f"delete from {table}", ())  # noqa: S608
    with en_tant_que(bd, x["uid"], x["email"]):
        bd.execute(
            "update alertes set vue_le = now(), reglee_le = now() where id = %s", (e["alerte"],)
        )
        bd.execute(
            "update reglages set transcription_minutes_jour = 30 where organisation_id = %s",
            (x["org"],),
        )


def test_un_livreur_ne_voit_ni_la_cloche_ni_les_relances(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@kola.ci")
    alerte_et_relance(bd, x)
    livreur = creer_compte(bd, "livreur@kola.ci")
    ajouter_membre(bd, x["org"], livreur, "livreur")
    with en_tant_que(bd, livreur, "livreur@kola.ci"):
        for table in ("alertes", "relances_planifiees"):
            assert bd.execute(f"select count(*) as n from {table}").fetchone()["n"] == 0  # noqa: S608
