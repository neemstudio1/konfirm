"""Migrations 0004, 0005 et 0006 : configuration du business. Vérifié en rôle « authenticated »,
comme le navigateur et l'API le feront."""

import uuid
from typing import Any

import psycopg
import pytest
from aide_bd import ajouter_membre, creer_compte, creer_organisation, en_tant_que
from psycopg import errors

# Tables reliées à l'organisation, et tables reliées à un marché.
TABLES_ORGANISATION = ("marches", "boutiques", "transitaires", "reglages", "objectifs")
TABLES_MARCHE = ("couts_marche", "agences", "comptes_tresorerie")
TABLES = TABLES_ORGANISATION + TABLES_MARCHE


def organisation_de(bd: Any, table: str) -> set[Any]:
    """Organisations des lignes visibles de `table`, en passant par le marché s'il le faut."""
    if table in TABLES_MARCHE:
        sql = f"select m.organisation_id from {table} t join marches m on m.id = t.marche_id"  # noqa: S608
    else:
        sql = f"select organisation_id from {table}"  # noqa: S608
    return {r["organisation_id"] for r in bd.execute(sql).fetchall()}


def creer_marche(bd: Any, org: Any, code: str = "CI") -> Any:
    return bd.execute(
        "insert into marches (organisation_id, code) values (%s, %s) returning id", (org, code)
    ).fetchone()["id"]


def organisation_remplie(bd: Any, email: str) -> tuple[uuid.UUID, Any, Any]:
    """Une organisation avec une ligne dans chaque table de configuration."""
    uid = creer_compte(bd, email)
    org = creer_organisation(bd, uid, email)
    with en_tant_que(bd, uid, email):
        ci = creer_marche(bd, org, "CI")
        bd.execute(
            "insert into couts_marche (marche_id, livraison, colis_refuse) values (%s, 2500, 1500)",
            (ci,),
        )
        bd.execute(
            "insert into agences (marche_id, nom, livraison, colis_refuse)"
            " values (%s, 'ML Ship Africa', 2000, 1000)",
            (ci,),
        )
        bd.execute(
            "insert into comptes_tresorerie (marche_id, type, nom)"
            " values (%s, 'mobile_money', 'Wave CI')",
            (ci,),
        )
        boutique = bd.execute(
            "insert into boutiques (organisation_id, nom, domaine_shopify)"
            " values (%s, 'Boutique', %s) returning id",
            (org, f"{email.split('@')[0]}.myshopify.com"),
        ).fetchone()["id"]
        bd.execute(
            "insert into boutique_marches (boutique_id, marche_id) values (%s, %s)", (boutique, ci)
        )
        bd.execute(
            "insert into transitaires (organisation_id, nom, pays_depart)"
            " values (%s, 'T', 'Chine')",
            (org,),
        )
        bd.execute(
            "insert into objectifs (organisation_id, mois, benefice_vise)"
            " values (%s, '2027-01-01', 3000000)",
            (org,),
        )
    return uid, org, ci


def refuse(bd: Any, sql: str, params: tuple[Any, ...] = ()) -> None:
    """La requête doit échouer (droit ou règle RLS), sans casser la transaction."""
    with pytest.raises(psycopg.DatabaseError), bd.transaction():
        bd.execute(sql, params)


def test_nouvelle_organisation_a_ses_reglages_mais_aucun_marche(bd: Any) -> None:
    uid = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, uid, "p@exemple.com")
    with en_tant_que(bd, uid, "p@exemple.com"):
        assert bd.execute("select * from marches").fetchall() == []
        reglages = bd.execute("select * from reglages").fetchall()
        # tous les pays du monde pour choisir, les 15 de départ en tête
        pays = bd.execute("select code from technique.marches_reference order by ordre").fetchall()
    codes = [p["code"] for p in pays]
    assert codes[:15] == [
        "CI", "SN", "CM", "MA", "ML", "BF", "KE", "CD", "GA", "CG", "GN", "NE", "TD", "ZM", "CF",
    ]  # fmt: skip
    assert len(codes) == len(set(codes)) == 242
    assert {"FR", "BJ", "TG", "NG", "BR", "US"} <= set(codes)
    assert len(reglages) == 1 and reglages[0]["organisation_id"] == org
    r = reglages[0]
    assert (r["seuil_low"], r["seuil_middle"]) == (15000, 29900)
    assert (r["objectif_confirmation"], r["objectif_livraison"]) == (75, 65)


def test_un_marche_cree_est_pre_rempli_depuis_le_referentiel(bd: Any) -> None:
    uid = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, uid, "p@exemple.com")
    with en_tant_que(bd, uid, "p@exemple.com"):
        creer_marche(bd, org, "CM")
        m = bd.execute("select * from marches").fetchone()
        assert (m["nom"], m["devise"], m["fuseau"], m["indicatif"], m["langue"], m["actif"]) == (
            "Cameroun", "XAF", "Africa/Douala", "+237", "fr", True,
        )  # fmt: skip
        # pas deux fois le même pays, et pas de pays inconnu
        refuse(bd, "insert into marches (organisation_id, code) values (%s, 'CM')", (org,))
        refuse(bd, "insert into marches (organisation_id, code) values (%s, 'XX')", (org,))
        # un pays hors des 15 de départ
        creer_marche(bd, org, "BR")
        br = bd.execute("select * from marches where code = 'BR'").fetchone()
        assert (br["nom"], br["devise"], br["fuseau"], br["indicatif"], br["langue"]) == (
            "Brésil", "BRL", "America/Sao_Paulo", "+55", "en",
        )  # fmt: skip


def test_un_marche_en_pause_sort_de_la_liste_des_filtres(bd: Any) -> None:
    uid = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, uid, "p@exemple.com")
    with en_tant_que(bd, uid, "p@exemple.com"):
        for code in ("CI", "SN", "CM"):
            creer_marche(bd, org, code)
        bd.execute("update marches set actif = false where code = 'SN'")
        actifs = {r["code"] for r in bd.execute("select code from marches where actif").fetchall()}
    assert actifs == {"CI", "CM"}


def test_deux_organisations_ne_voient_jamais_la_configuration_de_l_autre(bd: Any) -> None:
    a, org_a, _ = organisation_remplie(bd, "a@exemple.com")
    b, org_b, marche_b = organisation_remplie(bd, "b@exemple.com")
    for uid, email, org in ((a, "a@exemple.com", org_a), (b, "b@exemple.com", org_b)):
        with en_tant_que(bd, uid, email):
            for table in TABLES:
                assert organisation_de(bd, table) == {org}, table
    # et personne n'écrit chez l'autre
    with en_tant_que(bd, a, "a@exemple.com"):
        refuse(bd, "insert into marches (organisation_id, code) values (%s, 'SN')", (org_b,))
        for sql in (
            "insert into agences (marche_id, nom) values (%s, 'Pirate')",
            "insert into couts_marche (marche_id) values (%s)",
            "insert into comptes_tresorerie (marche_id, type, nom) values (%s, 'banque', 'X')",
        ):
            refuse(bd, sql, (marche_b,))
        assert (
            bd.execute(
                "update marches set actif = false where organisation_id = %s returning 1", (org_b,)
            ).fetchall()
            == []
        )
        assert (
            bd.execute(
                "update agences set livraison = 0 where marche_id = %s returning 1", (marche_b,)
            ).fetchall()
            == []
        )


def test_le_livreur_ne_voit_rien_et_la_confirmatrice_ne_voit_pas_la_tresorerie(bd: Any) -> None:
    p, org, ci = organisation_remplie(bd, "p@exemple.com")
    liv = creer_compte(bd, "liv@exemple.com")
    conf = creer_compte(bd, "conf@exemple.com")
    ajouter_membre(bd, org, liv, "livreur")
    ajouter_membre(bd, org, conf, "confirmatrice")
    with en_tant_que(bd, liv, "liv@exemple.com"):
        for table in TABLES:
            assert organisation_de(bd, table) == set(), table
    with en_tant_que(bd, conf, "conf@exemple.com"):
        assert bd.execute("select * from marches").fetchall()
        assert bd.execute("select * from agences").fetchall()
        assert bd.execute("select * from comptes_tresorerie").fetchall() == []
        # lire n'est pas modifier
        assert bd.execute("update marches set actif = false returning 1").fetchall() == []
        assert bd.execute("update reglages set seuil_low = 1 returning 1").fetchall() == []
        refuse(bd, "insert into agences (marche_id, nom) values (%s, 'X')", (ci,))
        refuse(bd, "insert into marches (organisation_id, code) values (%s, 'SN')", (org,))


def test_les_secrets_d_une_boutique_ne_sont_jamais_lisibles(bd: Any) -> None:
    p, _, _ = organisation_remplie(bd, "p@exemple.com")
    bd.execute(
        "update boutiques set jeton_acces_chiffre = 'chiffre', jeton_rafraichissement_chiffre = 'x'"
    )
    with en_tant_que(bd, p, "p@exemple.com"):
        assert bd.execute("select nom, domaine_shopify, etat from boutiques").fetchall()
        for colonne in (
            "jeton_acces_chiffre",
            "jeton_rafraichissement_chiffre",
            "jeton_expire_le",
            "rafraichissement_expire_le",
        ):
            with pytest.raises(errors.InsufficientPrivilege), bd.transaction():
                bd.execute(f"select {colonne} from boutiques")  # noqa: S608
            refuse(bd, f"update boutiques set {colonne} = 'autre'")  # noqa: S608


def test_rien_ne_se_supprime(bd: Any) -> None:
    p, _, _ = organisation_remplie(bd, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        for table in TABLES:
            refuse(bd, f"delete from {table}")  # noqa: S608


def test_un_seul_compte_par_defaut_par_marche(bd: Any) -> None:
    p, _, ci = organisation_remplie(bd, "p@exemple.com")
    nouveau = (
        "insert into comptes_tresorerie (marche_id, type, nom, defaut_payer)"
        " values (%s, 'banque', 'Banque CI', true)"
    )
    with en_tant_que(bd, p, "p@exemple.com"):
        bd.execute("update comptes_tresorerie set defaut_payer = true")
        refuse(bd, nouveau, (ci,))
        # un compte fermé ne gêne plus
        bd.execute("update comptes_tresorerie set ferme = true")
        bd.execute(nouveau, (ci,))


def test_les_valeurs_absurdes_sont_refusees(bd: Any) -> None:
    p, org, ci = organisation_remplie(bd, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        refuse(bd, "update reglages set seuil_low = 40000")  # au-dessus du seuil middle
        refuse(bd, "update reglages set objectif_confirmation = 120")
        refuse(bd, "update couts_marche set livraison = -1")
        refuse(bd, "update couts_marche set commission_pct = 101")
        refuse(bd, "update agences set frais_par_commande = -5")
        refuse(bd, "update marches set taux_vers_xof = 0")
        refuse(bd, "update agences set type = 'autre'")
        refuse(bd, "insert into couts_marche (marche_id) values (%s)", (uuid.uuid4(),))
        refuse(
            bd,
            "insert into objectifs (organisation_id, mois) values (%s, '2027-02-15')",
            (org,),
        )
