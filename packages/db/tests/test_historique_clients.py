"""Migration 0008 : import de l'historique, historique agrégé et liste noire (J06)."""

from typing import Any

from aide_bd import ajouter_membre, creer_compte, en_tant_que
from test_commandes import boutique_avec_commande, refuse, un

TEL = "+2250700000099"


def avec_historique(bd: Any, email: str) -> dict[str, Any]:
    """Boutique avec commande, un import fini, une journée d'historique et un numéro bloqué."""
    x = boutique_avec_commande(bd, email)
    x["import"] = un(
        bd,
        "insert into imports_shopify (boutique_id, du, au, etat) values"
        " (%s, '2026-01-01', '2026-12-24', 'fini') returning id",
        (x["boutique"],),
    )
    produit = bd.execute(
        "select produit_id from commandes where id = %s", (x["commande"],)
    ).fetchone()["produit_id"]
    bd.execute(
        "insert into historique_commandes_jour values (%s, '2026-06-01', 'CI', 4)", (produit,)
    )
    x["produit"] = produit
    x["liste"] = un(
        bd,
        "insert into liste_noire (organisation_id, telephone) values (%s, %s) returning id",
        (x["org"], TEL),
    )
    bd.execute(
        "insert into signalements_liste_noire (liste_noire_id, utilisateur_id, motif)"
        " values (%s, %s, 'n''a pas commandé')",
        (x["liste"], x["uid"]),
    )
    return x


TABLES = ("imports_shopify", "historique_commandes_jour", "liste_noire", "signalements_liste_noire")


def test_une_organisation_ne_lit_rien_de_l_autre(bd: Any) -> None:
    a = avec_historique(bd, "a@exemple.com")
    b = avec_historique(bd, "b@exemple.com")
    with en_tant_que(bd, a["uid"], a["email"]):
        assert bd.execute("select id from imports_shopify").fetchall() == [{"id": a["import"]}]
        assert [
            r["produit_id"]
            for r in bd.execute("select produit_id from historique_commandes_jour").fetchall()
        ] == [a["produit"]]
        assert bd.execute("select id from liste_noire").fetchall() == [{"id": a["liste"]}]
        assert len(bd.execute("select * from signalements_liste_noire").fetchall()) == 1
        # rien à faire sur la liste noire de B
        assert (
            bd.execute(
                "delete from liste_noire where id = %s returning 1", (b["liste"],)
            ).fetchall()
            == []
        )
        refuse(
            bd,
            "insert into liste_noire (organisation_id, telephone) values (%s, '+2250700000001')",
            (b["org"],),
        )
        refuse(
            bd,
            "insert into imports_shopify (boutique_id, du, au) values (%s, '2026-01-01', now())",
            (b["boutique"],),
        )


def test_le_livreur_ne_voit_rien(bd: Any) -> None:
    x = avec_historique(bd, "p@exemple.com")
    uid = creer_compte(bd, "livreur@exemple.com")
    ajouter_membre(bd, x["org"], uid, "livreur")
    with en_tant_que(bd, uid, "livreur@exemple.com"):
        for table in TABLES:
            assert bd.execute(f"select 1 from {table}").fetchall() == [], table  # noqa: S608


def test_liste_noire_par_role_et_signalement_en_son_nom(bd: Any) -> None:
    x = avec_historique(bd, "p@exemple.com")
    conf = creer_compte(bd, "conf@exemple.com")
    media = creer_compte(bd, "media@exemple.com")
    ajouter_membre(bd, x["org"], conf, "confirmatrice")
    ajouter_membre(bd, x["org"], media, "media_buyer")
    with en_tant_que(bd, conf, "conf@exemple.com"):
        # la confirmatrice signale le même numéro en son nom : deux signalements
        bd.execute(
            "insert into signalements_liste_noire (liste_noire_id, utilisateur_id, motif)"
            " values (%s, %s, 'refus à la porte')",
            (x["liste"], conf),
        )
        assert len(bd.execute("select * from signalements_liste_noire").fetchall()) == 2
        # … mais jamais au nom d'un autre
        refuse(
            bd,
            "insert into signalements_liste_noire (liste_noire_id, utilisateur_id) values (%s, %s)",
            (x["liste"], media),
        )
        nouveau = un(
            bd,
            "insert into liste_noire (organisation_id, telephone)"
            " values (%s, '+2250700000055') returning id",
            (x["org"],),
        )
        assert bd.execute(
            "delete from liste_noire where id = %s returning 1", (nouveau,)
        ).fetchall()
    with en_tant_que(bd, media, "media@exemple.com"):
        assert bd.execute("select id from liste_noire").fetchall()  # il voit
        refuse(
            bd,
            "insert into liste_noire (organisation_id, telephone) values (%s, '+2250700000066')",
            (x["org"],),
        )
        assert bd.execute("delete from liste_noire returning 1").fetchall() == []


def test_le_navigateur_n_ecrit_pas_l_historique_ni_l_avancement(bd: Any) -> None:
    x = avec_historique(bd, "p@exemple.com")
    with en_tant_que(bd, x["uid"], x["email"]):
        refuse(
            bd,
            "insert into historique_commandes_jour values (%s, '2026-06-02', 'CI', 1)",
            (x["produit"],),
        )
        refuse(bd, "update imports_shopify set lignes = 999")
        refuse(bd, "update imports_shopify set curseur = 'x'")
        # relancer = remettre en attente, rien d'autre
        refuse(bd, "update imports_shopify set etat = 'fini'")
        assert bd.execute("update imports_shopify set etat = 'en_attente' returning 1").fetchall()


def test_un_seul_import_actif_par_boutique(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    bd.execute(
        "insert into imports_shopify (boutique_id, du, au) values (%s, '2026-10-01', '2026-12-24')",
        (x["boutique"],),
    )
    refuse(
        bd,
        "insert into imports_shopify (boutique_id, du, au) values (%s, '2026-01-01', '2026-09-30')",
        (x["boutique"],),
    )
    refuse(
        bd,
        "insert into imports_shopify (boutique_id, du, au) values (%s, '2026-12-25', '2026-12-24')",
        (x["boutique"],),
    )
