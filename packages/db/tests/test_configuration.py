"""Migration 0004 : configuration du business. Vérifié en rôle « authenticated »,
comme le navigateur et l'API le feront."""

import uuid
from typing import Any

import psycopg
import pytest
from aide_bd import ajouter_membre, creer_compte, creer_organisation, en_tant_que
from psycopg import errors

TABLES = (
    "marches",
    "couts_marche",
    "boutiques",
    "agences",
    "agence_tarifs_pays",
    "transitaires",
    "reglages",
    "comptes_tresorerie",
    "objectifs",
)


def organisation_remplie(bd: Any, email: str) -> tuple[uuid.UUID, Any]:
    """Une organisation avec une ligne dans chaque table de configuration."""
    uid = creer_compte(bd, email)
    org = creer_organisation(bd, uid, email)
    with en_tant_que(bd, uid, email):
        bd.execute(
            "insert into couts_marche (organisation_id, marche, livraison, colis_refuse,"
            " commission_pct) values (%s, 'CI', 2500, 1500, 0)",
            (org,),
        )
        bd.execute(
            "insert into boutiques (organisation_id, nom, domaine_shopify, marches)"
            " values (%s, 'Boutique', %s, '{CI}')",
            (org, f"{email}.myshopify.com"),
        )
        agence = bd.execute(
            "insert into agences (organisation_id, nom) values (%s, 'ML Ship Africa') returning id",
            (org,),
        ).fetchone()["id"]
        bd.execute(
            "insert into agence_tarifs_pays (agence_id, marche, livraison, colis_refuse)"
            " values (%s, 'CI', 2000, 1000)",
            (agence,),
        )
        bd.execute(
            "insert into transitaires (organisation_id, nom, pays_depart)"
            " values (%s, 'T', 'Chine')",
            (org,),
        )
        bd.execute(
            "insert into comptes_tresorerie (organisation_id, marche, type, nom)"
            " values (%s, 'CI', 'mobile_money', 'Wave CI')",
            (org,),
        )
        bd.execute(
            "insert into objectifs (organisation_id, mois, benefice_vise)"
            " values (%s, '2027-01-01', 3000000)",
            (org,),
        )
    return uid, org


def refuse(bd: Any, sql: str, params: tuple[Any, ...] = ()) -> None:
    """La requête doit échouer (droit ou règle RLS), sans casser la transaction."""
    with pytest.raises(psycopg.DatabaseError), bd.transaction():
        bd.execute(sql, params)


def test_nouvelle_organisation_recoit_ses_15_pays_et_ses_reglages(bd: Any) -> None:
    uid = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, uid, "p@exemple.com")
    with en_tant_que(bd, uid, "p@exemple.com"):
        lus = bd.execute("select code, devise, fuseau, indicatif, actif from marches").fetchall()
        reglages = bd.execute("select * from reglages").fetchall()
    ordre = [
        r["code"] for r in bd.execute("select code from technique.marches_reference order by ordre")
    ]
    marches = sorted(lus, key=lambda m: ordre.index(m["code"]))
    assert [m["code"] for m in marches] == [
        "CI", "SN", "CM", "MA", "ML", "BF", "KE", "CD", "GA", "CG", "GN", "NE", "TD", "ZM", "CF",
    ]  # fmt: skip
    assert marches[0] == {
        "code": "CI",
        "devise": "XOF",
        "fuseau": "Africa/Abidjan",
        "indicatif": "+225",
        "actif": True,
    }
    assert {m["devise"] for m in marches} == {"XOF", "XAF", "MAD", "KES", "CDF", "GNF", "ZMW"}
    assert len(reglages) == 1 and reglages[0]["organisation_id"] == org
    r = reglages[0]
    assert (r["seuil_low"], r["seuil_middle"]) == (15000, 29900)
    assert (r["objectif_confirmation"], r["objectif_livraison"]) == (75, 65)


def test_un_marche_en_pause_sort_de_la_liste_des_filtres(bd: Any) -> None:
    uid = creer_compte(bd, "p@exemple.com")
    creer_organisation(bd, uid, "p@exemple.com")
    with en_tant_que(bd, uid, "p@exemple.com"):
        bd.execute("update marches set actif = false where code = 'SN'")
        actifs = [r["code"] for r in bd.execute("select code from marches where actif").fetchall()]
    assert "SN" not in actifs and "CI" in actifs and len(actifs) == 14


def test_deux_organisations_ne_voient_jamais_la_configuration_de_l_autre(bd: Any) -> None:
    a, org_a = organisation_remplie(bd, "a@exemple.com")
    b, org_b = organisation_remplie(bd, "b@exemple.com")
    for uid, email in ((a, "a@exemple.com"), (b, "b@exemple.com")):
        with en_tant_que(bd, uid, email):
            for table in TABLES:
                colonne = "agence_id" if table == "agence_tarifs_pays" else "organisation_id"
                lignes = bd.execute(f"select {colonne} from {table}").fetchall()  # noqa: S608
                assert lignes, table
                if table == "agence_tarifs_pays":
                    orgs = {
                        r["organisation_id"]
                        for r in bd.execute(
                            "select a.organisation_id from agence_tarifs_pays t"
                            " join agences a on a.id = t.agence_id"
                        ).fetchall()
                    }
                else:
                    orgs = {r["organisation_id"] for r in lignes}
                assert len(orgs) == 1, table
    # et personne n'écrit chez l'autre
    agence_b = bd.execute("select id from agences where organisation_id = %s", (org_b,)).fetchone()[
        "id"
    ]
    with en_tant_que(bd, a, "a@exemple.com"):
        refuse(bd, "insert into agences (organisation_id, nom) values (%s, 'Pirate')", (org_b,))
        refuse(
            bd,
            "insert into agence_tarifs_pays (agence_id, marche, livraison, colis_refuse)"
            " values (%s, 'SN', 1, 1)",
            (agence_b,),
        )
        assert (
            bd.execute(
                "update marches set actif = false where organisation_id = %s returning 1", (org_b,)
            ).fetchall()
            == []
        )
        assert (
            bd.execute(
                "update agence_tarifs_pays set livraison = 0 where agence_id = %s returning 1",
                (agence_b,),
            ).fetchall()
            == []
        )


def test_le_livreur_ne_voit_rien_et_la_confirmatrice_ne_voit_pas_la_tresorerie(bd: Any) -> None:
    p, org = organisation_remplie(bd, "p@exemple.com")
    liv = creer_compte(bd, "liv@exemple.com")
    conf = creer_compte(bd, "conf@exemple.com")
    ajouter_membre(bd, org, liv, "livreur")
    ajouter_membre(bd, org, conf, "confirmatrice")
    with en_tant_que(bd, liv, "liv@exemple.com"):
        for table in TABLES:
            colonne = "agence_id" if table == "agence_tarifs_pays" else "organisation_id"
            assert bd.execute(f"select {colonne} from {table}").fetchall() == [], table  # noqa: S608
    with en_tant_que(bd, conf, "conf@exemple.com"):
        assert bd.execute("select * from marches").fetchall()
        assert bd.execute("select * from agence_tarifs_pays").fetchall()
        assert bd.execute("select * from comptes_tresorerie").fetchall() == []
        # lire n'est pas modifier
        assert bd.execute("update marches set actif = false returning 1").fetchall() == []
        assert bd.execute("update reglages set seuil_low = 1 returning 1").fetchall() == []
        refuse(bd, "insert into agences (organisation_id, nom) values (%s, 'X')", (org,))


def test_les_secrets_d_une_boutique_ne_sont_jamais_lisibles(bd: Any) -> None:
    p, _ = organisation_remplie(bd, "p@exemple.com")
    bd.execute("update boutiques set secret_webhook_chiffre = 'chiffre', jeton_app_chiffre = 'x'")
    with en_tant_que(bd, p, "p@exemple.com"):
        assert bd.execute("select nom, domaine_shopify from boutiques").fetchall()
        for colonne in ("secret_webhook_chiffre", "jeton_app_chiffre"):
            with pytest.raises(errors.InsufficientPrivilege), bd.transaction():
                bd.execute(f"select {colonne} from boutiques")  # noqa: S608
            refuse(bd, f"update boutiques set {colonne} = 'autre'")  # noqa: S608


def test_rien_ne_se_supprime_sauf_un_tarif_d_agence(bd: Any) -> None:
    p, _ = organisation_remplie(bd, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        for table in TABLES:
            if table != "agence_tarifs_pays":
                refuse(bd, f"delete from {table}")  # noqa: S608
        assert len(bd.execute("delete from agence_tarifs_pays returning id").fetchall()) == 1
        assert bd.execute("select count(*) as n from agence_tarifs_pays").fetchone()["n"] == 0


def test_un_seul_compte_par_defaut_par_pays(bd: Any) -> None:
    p, org = organisation_remplie(bd, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        bd.execute("update comptes_tresorerie set defaut_payer = true")
        refuse(
            bd,
            "insert into comptes_tresorerie (organisation_id, marche, type, nom, defaut_payer)"
            " values (%s, 'CI', 'banque', 'Banque CI', true)",
            (org,),
        )
        # un compte fermé ne gêne plus
        bd.execute("update comptes_tresorerie set ferme = true")
        bd.execute(
            "insert into comptes_tresorerie (organisation_id, marche, type, nom, defaut_payer)"
            " values (%s, 'CI', 'banque', 'Banque CI', true)",
            (org,),
        )


def test_les_valeurs_absurdes_sont_refusees(bd: Any) -> None:
    p, org = organisation_remplie(bd, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        refuse(bd, "update reglages set seuil_low = 40000")  # au-dessus du seuil middle
        refuse(bd, "update reglages set objectif_confirmation = 120")
        refuse(bd, "update couts_marche set livraison = -1")
        refuse(bd, "update couts_marche set commission_pct = 101")
        refuse(bd, "update marches set taux_vers_xof = 0 where code = 'MA'")
        refuse(bd, "update agences set type = 'autre'")
        refuse(
            bd,
            "insert into couts_marche (organisation_id, marche) values (%s, 'XX')",
            (org,),
        )
        refuse(
            bd,
            "insert into objectifs (organisation_id, mois) values (%s, '2027-02-15')",
            (org,),
        )
