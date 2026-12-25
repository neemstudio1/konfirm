"""Migration 0006 : boutiques Shopify, produits, clients, commandes (J05).

Les commandes, clients et produits reçus de Shopify sont écrits par le worker, qui se connecte
sans passer par la RLS : ici, la connexion de test hors « en_tant_que » joue ce rôle.
"""

from typing import Any

import psycopg
import pytest
from aide_bd import ajouter_membre, creer_compte, creer_organisation, en_tant_que

TABLES_BOUTIQUE = ("produits", "clients", "commandes", "webhooks_recus", "boutique_marches")


def refuse(bd: Any, sql: str, params: tuple[Any, ...] = ()) -> None:
    with pytest.raises(psycopg.DatabaseError), bd.transaction():
        bd.execute(sql, params)


def un(bd: Any, sql: str, params: tuple[Any, ...] = ()) -> Any:
    return bd.execute(sql, params).fetchone()["id"]


def boutique_avec_commande(bd: Any, email: str) -> dict[str, Any]:
    """Organisation, marché CI, boutique, agence, produit, client et une commande."""
    uid = creer_compte(bd, email)
    org = creer_organisation(bd, uid, email)
    nom = email.split("@")[0]
    ci = un(
        bd, "insert into marches (organisation_id, code) values (%s, 'CI') returning id", (org,)
    )
    boutique = un(
        bd,
        "insert into boutiques (organisation_id, nom, domaine_shopify) values (%s, %s, %s)"
        " returning id",
        (org, nom, f"{nom}.myshopify.com"),
    )
    bd.execute("insert into boutique_marches values (%s, %s)", (boutique, ci))
    agence = un(bd, "insert into agences (marche_id, nom) values (%s, 'ML') returning id", (ci,))
    produit = un(
        bd,
        "insert into produits (boutique_id, nom, niche_id, prix_achat, produit_shopify)"
        " values (%s, 'Montre', 5, 3000, '81234') returning id",
        (boutique,),
    )
    client = un(
        bd,
        "insert into clients (boutique_id, telephone) values (%s, '+2250700000012') returning id",
        (boutique,),
    )
    commande = un(
        bd,
        "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant, recue_le)"
        " values (%s, '5001', %s, %s, 15000, now()) returning id",
        (boutique, produit, client),
    )
    bd.execute(
        "insert into lignes_commande (commande_id, unites, prix_unitaire) values (%s, 1, 15000)",
        (commande,),
    )
    bd.execute(
        "insert into webhooks_recus (boutique_id, webhook_id, sujet)"
        " values (%s, 'w1', 'orders/create')",
        (boutique,),
    )
    return {
        "uid": uid, "email": email, "org": org, "ci": ci, "boutique": boutique, "agence": agence,
        "produit": produit, "client": client, "commande": commande,
    }  # fmt: skip


def boutiques_visibles(bd: Any, table: str) -> set[Any]:
    return {r["boutique_id"] for r in bd.execute(f"select boutique_id from {table}").fetchall()}  # noqa: S608


def test_deux_organisations_ne_voient_jamais_les_commandes_de_l_autre(bd: Any) -> None:
    a = boutique_avec_commande(bd, "a@exemple.com")
    b = boutique_avec_commande(bd, "b@exemple.com")
    for x in (a, b):
        with en_tant_que(bd, x["uid"], x["email"]):
            for table in TABLES_BOUTIQUE:
                assert boutiques_visibles(bd, table) == {x["boutique"]}, table
            assert len(bd.execute("select * from lignes_commande").fetchall()) == 1
    with en_tant_que(bd, a["uid"], a["email"]):
        assert (
            bd.execute(
                "update commandes set statut = 'annulee' where id = %s returning 1",
                (b["commande"],),
            ).fetchall()
            == []
        )
        refuse(
            bd,
            "insert into produits (boutique_id, nom, niche_id, prix_achat) values (%s, 'X', 1, 1)",
            (b["boutique"],),
        )
        refuse(bd, "insert into boutique_marches values (%s, %s)", (b["boutique"], b["ci"]))


def test_droits_par_role_sur_les_commandes_et_les_produits(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    roles = {
        r: creer_compte(bd, f"{r}@exemple.com") for r in ("livreur", "confirmatrice", "media_buyer")
    }
    for role, uid in roles.items():
        ajouter_membre(bd, x["org"], uid, role)
    with en_tant_que(bd, roles["livreur"], "livreur@exemple.com"):
        for table in TABLES_BOUTIQUE:
            assert boutiques_visibles(bd, table) == set(), table
    with en_tant_que(bd, roles["confirmatrice"], "confirmatrice@exemple.com"):
        assert bd.execute(
            "update commandes set statut = 'confirmee' where id = %s returning 1", (x["commande"],)
        ).fetchall()
        assert bd.execute("update clients set liste_noire = true returning 1").fetchall()
        refuse(
            bd,
            "insert into produits (boutique_id, nom, niche_id, prix_achat) values (%s, 'X', 1, 1)",
            (x["boutique"],),
        )
        # le journal des webhooks relève de la configuration, que la confirmatrice voit
        assert bd.execute("select * from webhooks_recus").fetchall()
    with en_tant_que(bd, roles["media_buyer"], "media_buyer@exemple.com"):
        bd.execute(
            "insert into produits (boutique_id, nom, niche_id, prix_achat)"
            " values (%s, 'Lampe', 6, 2000)",
            (x["boutique"],),
        )
        assert bd.execute("update commandes set statut = 'annulee' returning 1").fetchall() == []


def test_le_navigateur_ne_cree_ni_ne_supprime_aucune_commande(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    with en_tant_que(bd, x["uid"], x["email"]):
        refuse(
            bd,
            "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant,"
            " recue_le) values (%s, '9', %s, %s, 1, now())",
            (x["boutique"], x["produit"], x["client"]),
        )
        refuse(
            bd,
            "insert into clients (boutique_id, telephone) values (%s, '+22501')",
            (x["boutique"],),
        )
        for table in ("commandes", "lignes_commande", "clients", "produits", "webhooks_recus"):
            refuse(bd, f"delete from {table}")  # noqa: S608
        # le montant et le client d'une commande ne se changent pas à la main
        refuse(bd, "update commandes set montant = 1")
        refuse(bd, "update boutiques set etat = 'connectee'")


def test_un_meme_webhook_ne_cree_qu_une_commande(bd: Any) -> None:
    x = boutique_avec_commande(bd, "p@exemple.com")
    refuse(
        bd,
        "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant, recue_le)"
        " values (%s, '5001', %s, %s, 15000, now())",
        (x["boutique"], x["produit"], x["client"]),
    )
    refuse(
        bd,
        "insert into webhooks_recus (boutique_id, webhook_id, sujet)"
        " values (%s, 'w1', 'orders/create')",
        (x["boutique"],),
    )


def test_une_commande_ne_melange_jamais_deux_boutiques(bd: Any) -> None:
    x = boutique_avec_commande(bd, "a@exemple.com")
    y = boutique_avec_commande(bd, "b@exemple.com")
    nouvelle = (
        "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant, recue_le)"
        " values (%s, '7', %s, %s, 1, now())"
    )
    refuse(bd, nouvelle, (x["boutique"], y["produit"], x["client"]))
    refuse(bd, nouvelle, (x["boutique"], x["produit"], y["client"]))
    # l'agence doit livrer dans un des marchés de la boutique
    refuse(bd, "update commandes set agence_id = %s where id = %s", (y["agence"], x["commande"]))
    bd.execute("update commandes set agence_id = %s where id = %s", (x["agence"], x["commande"]))
    # un marché d'une autre organisation ne s'ajoute pas à la boutique
    refuse(bd, "insert into boutique_marches values (%s, %s)", (x["boutique"], y["ci"]))


def test_regles_des_boutiques_produits_et_clients(bd: Any) -> None:
    x = boutique_avec_commande(bd, "a@exemple.com")
    y = creer_organisation(bd, creer_compte(bd, "b@exemple.com"), "b@exemple.com")
    # une boutique Shopify n'appartient qu'à une organisation, et finit par .myshopify.com
    refuse(
        bd,
        "insert into boutiques (organisation_id, nom, domaine_shopify)"
        " values (%s, 'X', 'a.myshopify.com')",
        (y,),
    )
    refuse(
        bd,
        "insert into boutiques (organisation_id, nom, domaine_shopify)"
        " values (%s, 'X', 'boutique.com')",
        (y,),
    )
    # produit reçu de Shopify sans fiche : il est créé « à compléter », sans niche ni prix d'achat
    bd.execute(
        "insert into produits (boutique_id, nom, produit_shopify, a_completer)"
        " values (%s, 'Inconnu', '999', true)",
        (x["boutique"],),
    )
    refuse(bd, "insert into produits (boutique_id, nom) values (%s, 'Incomplet')", (x["boutique"],))
    refuse(
        bd,
        "insert into produits (boutique_id, nom, produit_shopify, a_completer)"
        " values (%s, 'Bis', '999', true)",
        (x["boutique"],),
    )
    # téléphone au format international, une seule fois par boutique
    refuse(
        bd,
        "insert into clients (boutique_id, telephone) values (%s, '0700000012')",
        (x["boutique"],),
    )
    refuse(
        bd,
        "insert into clients (boutique_id, telephone) values (%s, '+2250700000012')",
        (x["boutique"],),
    )
