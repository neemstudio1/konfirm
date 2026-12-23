"""Migration 0003 : comptes, équipe, rôles. Tout est vérifié comme le ferait le navigateur,
en rôle « authenticated » avec les informations du jeton (request.jwt.claims)."""

import hashlib
import json
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from typing import Any

import psycopg
import pytest
from konfirm_db import droits
from konfirm_db.migrer import migrer
from psycopg import errors
from psycopg.rows import dict_row

TABLES = ("organisations", "utilisateurs", "membres", "invitations", "journal_audit")


@pytest.fixture
def bd(url_bd: str) -> Iterator[psycopg.Connection[dict[str, Any]]]:
    migrer(url_bd)
    with psycopg.connect(url_bd, autocommit=True, row_factory=dict_row) as cx:
        yield cx


def creer_compte(
    cx: psycopg.Connection[dict[str, Any]], email: str, meta: dict[str, str] | None = None
) -> uuid.UUID:
    ligne = cx.execute(
        "insert into auth.users (email, raw_user_meta_data) values (%s, %s) returning id",
        (email, json.dumps(meta or {})),
    ).fetchone()
    assert ligne is not None
    return uuid.UUID(str(ligne["id"]))


@contextmanager
def en_tant_que(
    cx: psycopg.Connection[dict[str, Any]], uid: uuid.UUID, email: str
) -> Iterator[psycopg.Connection[dict[str, Any]]]:
    """Ouvre une transaction avec le jeton de cet utilisateur, comme l'API le fera."""
    claims = json.dumps({"sub": str(uid), "email": email, "role": "authenticated"})
    with cx.transaction():
        cx.execute("set local role authenticated")
        cx.execute("select set_config('request.jwt.claims', %s, true)", (claims,))
        yield cx


def creer_organisation(cx: psycopg.Connection[dict[str, Any]], uid: uuid.UUID, email: str) -> Any:
    with en_tant_que(cx, uid, email):
        ligne = cx.execute(
            "select technique.creer_organisation("
            "'Boutique test', 'Africa/Abidjan', 3::smallint) as id"
        ).fetchone()
    assert ligne is not None
    return ligne["id"]


def ajouter_membre(
    cx: psycopg.Connection[dict[str, Any]], org: Any, uid: uuid.UUID, role: str
) -> None:
    cx.execute(
        "insert into membres (organisation_id, utilisateur_id, role) values (%s, %s, %s)",
        (org, uid, role),
    )


def inviter(
    cx: psycopg.Connection[dict[str, Any]],
    org: Any,
    par: uuid.UUID,
    email: str,
    role: str = "confirmatrice",
    expire_dans: timedelta = timedelta(days=7),
) -> str:
    jeton = uuid.uuid4().hex
    cx.execute(
        "insert into invitations (organisation_id, email, role, jeton_hash, expire_le, cree_par) "
        "values (%s, %s, %s, %s, now() + %s, %s)",
        (org, email, role, hashlib.sha256(jeton.encode()).hexdigest(), expire_dans, par),
    )
    return hashlib.sha256(jeton.encode()).hexdigest()


def test_compte_cree_la_ligne_utilisateur_par_email_et_par_google(bd: Any) -> None:
    a = creer_compte(bd, "awa@exemple.com")
    g = creer_compte(
        bd, "koffi@gmail.com", {"full_name": "Koffi Yao", "avatar_url": "https://photo/k.png"}
    )
    lignes = {r["email"]: r for r in bd.execute("select * from utilisateurs").fetchall()}
    assert lignes["awa@exemple.com"]["id"] == a and lignes["awa@exemple.com"]["nom"] is None
    assert lignes["koffi@gmail.com"]["id"] == g
    assert lignes["koffi@gmail.com"]["nom"] == "Koffi Yao"
    assert lignes["koffi@gmail.com"]["photo_url"] == "https://photo/k.png"


def test_liaison_google_complete_le_profil_sans_creer_de_doublon(bd: Any) -> None:
    a = creer_compte(bd, "awa@exemple.com")
    bd.execute(
        "update auth.users set raw_user_meta_data = %s where id = %s",
        (json.dumps({"name": "Awa Koné", "picture": "https://photo/a.png"}), a),
    )
    lignes = bd.execute("select * from utilisateurs").fetchall()
    assert len(lignes) == 1
    assert (lignes[0]["nom"], lignes[0]["photo_url"]) == ("Awa Koné", "https://photo/a.png")


def test_creer_organisation_rend_proprietaire(bd: Any) -> None:
    a = creer_compte(bd, "awa@exemple.com", {"full_name": "Awa Koné"})
    org = creer_organisation(bd, a, "awa@exemple.com")
    m = bd.execute("select * from membres where organisation_id = %s", (org,)).fetchall()
    assert [(x["utilisateur_id"], x["role"], x["initiales"]) for x in m] == [
        (a, "proprietaire", "AK")
    ]
    o = bd.execute("select * from organisations where id = %s", (org,)).fetchone()
    assert (o["debut_semaine"], o["fuseau"]) == (3, "Africa/Abidjan")


def test_deux_organisations_ne_se_voient_jamais(bd: Any) -> None:
    a = creer_compte(bd, "a@exemple.com")
    b = creer_compte(bd, "b@exemple.com")
    org_a = creer_organisation(bd, a, "a@exemple.com")
    org_b = creer_organisation(bd, b, "b@exemple.com")
    for uid, email, org in ((a, "a@exemple.com", org_a), (b, "b@exemple.com", org_b)):
        with en_tant_que(bd, uid, email):
            bd.execute(
                "select technique.journaliser(%s, 'essai', 'organisation', null, null, null)",
                (org,),
            )
            inviter(bd, org, uid, f"invite-{email}")
    for uid, email, autre, autre_uid in (
        (a, "a@exemple.com", org_b, b),
        (b, "b@exemple.com", org_a, a),
    ):
        with en_tant_que(bd, uid, email):
            assert not bd.execute("select 1 from organisations where id = %s", (autre,)).fetchall()
            for table in ("membres", "invitations", "journal_audit"):
                assert not bd.execute(
                    f"select 1 from {table} where organisation_id = %s", (autre,)
                ).fetchall(), table
            assert not bd.execute(
                "select 1 from utilisateurs where id = %s", (autre_uid,)
            ).fetchall()
            # et rien de l'autre ne passe en comptant tout
            assert bd.execute("select count(*) as n from organisations").fetchone()["n"] == 1


def test_sans_jeton_on_ne_lit_rien(bd: Any) -> None:
    a = creer_compte(bd, "a@exemple.com")
    creer_organisation(bd, a, "a@exemple.com")
    for role in ("anon", "authenticated"):
        with bd.transaction():
            bd.execute(f"set local role {role}")
            for table in TABLES:
                try:
                    with bd.transaction():
                        lignes = bd.execute(f"select * from {table}").fetchall()
                except errors.InsufficientPrivilege:
                    lignes = []
                assert lignes == [], (role, table)


def test_livreur_ne_voit_que_lui_meme_et_pas_le_journal(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    liv = creer_compte(bd, "liv@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    ajouter_membre(bd, org, liv, "livreur")
    with en_tant_que(bd, p, "p@exemple.com"):
        bd.execute("select technique.journaliser(%s, 'essai', 'equipe', null, null, null)", (org,))
    with en_tant_que(bd, liv, "liv@exemple.com"):
        membres = bd.execute("select utilisateur_id from membres").fetchall()
        assert [m["utilisateur_id"] for m in membres] == [liv]
        assert bd.execute("select * from journal_audit").fetchall() == []
        assert bd.execute("select * from invitations").fetchall() == []
    with en_tant_que(bd, p, "p@exemple.com"):
        assert len(bd.execute("select * from membres").fetchall()) == 2
        assert len(bd.execute("select * from journal_audit").fetchall()) == 1


def test_seule_la_direction_change_un_role(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    conf = creer_compte(bd, "c@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    ajouter_membre(bd, org, conf, "confirmatrice")
    with en_tant_que(bd, conf, "c@exemple.com"):
        n = bd.execute(
            "update membres set role = 'administrateur' where utilisateur_id = %s", (conf,)
        ).rowcount
    assert n == 0
    assert (
        bd.execute("select role from membres where utilisateur_id = %s", (conf,)).fetchone()["role"]
        == "confirmatrice"
    )


def test_un_administrateur_ne_touche_pas_au_role_de_proprietaire(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    adm = creer_compte(bd, "adm@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    ajouter_membre(bd, org, adm, "administrateur")
    with en_tant_que(bd, adm, "adm@exemple.com"):
        # rétrograder le propriétaire : ligne invisible pour la modification
        assert (
            bd.execute(
                "update membres set role = 'livreur' where utilisateur_id = %s", (p,)
            ).rowcount
            == 0
        )
    with pytest.raises(errors.InsufficientPrivilege), en_tant_que(bd, adm, "adm@exemple.com"):
        # se nommer propriétaire : refusé par la règle
        bd.execute("update membres set role = 'proprietaire' where utilisateur_id = %s", (adm,))
    with pytest.raises(errors.InsufficientPrivilege), en_tant_que(bd, adm, "adm@exemple.com"):
        inviter(bd, org, adm, "x@exemple.com", role="proprietaire")


def test_personne_ne_change_son_email_ni_ne_supprime(bd: Any) -> None:
    a = creer_compte(bd, "a@exemple.com")
    org = creer_organisation(bd, a, "a@exemple.com")
    with pytest.raises(errors.InsufficientPrivilege), en_tant_que(bd, a, "a@exemple.com"):
        bd.execute("update utilisateurs set email = 'b@exemple.com'")
    for table in TABLES:
        with pytest.raises(errors.InsufficientPrivilege), en_tant_que(bd, a, "a@exemple.com"):
            bd.execute(f"delete from {table}")
    with pytest.raises(errors.InsufficientPrivilege), en_tant_que(bd, a, "a@exemple.com"):
        bd.execute(
            "insert into journal_audit (organisation_id, action, objet_type) "
            "values (%s, 'faux', 'faux')",
            (org,),
        )


def test_invitation_acceptee_rattache_le_membre(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        jeton_hash = inviter(bd, org, p, "Invitee@Exemple.com")
    i = creer_compte(bd, "invitee@exemple.com", {"full_name": "Fatou Diop"})
    with en_tant_que(bd, i, "invitee@exemple.com"):
        r = bd.execute("select technique.accepter_invitation(%s) as org", (jeton_hash,)).fetchone()
        assert r["org"] == org
        moi = bd.execute("select role, initiales from membres where utilisateur_id = %s", (i,))
        assert moi.fetchone() == {"role": "confirmatrice", "initiales": "FD"}
        # et maintenant il voit son organisation
        assert len(bd.execute("select * from organisations").fetchall()) == 1
    with (
        pytest.raises(psycopg.DatabaseError, match="invitation_deja_utilisee"),
        en_tant_que(bd, i, "invitee@exemple.com"),
    ):
        bd.execute("select technique.accepter_invitation(%s)", (jeton_hash,))


def test_invitation_expiree_refusee(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        jeton_hash = inviter(bd, org, p, "i@exemple.com", expire_dans=timedelta(seconds=-1))
    i = creer_compte(bd, "i@exemple.com")
    with (
        pytest.raises(psycopg.DatabaseError, match="invitation_expiree"),
        en_tant_que(bd, i, "i@exemple.com"),
    ):
        bd.execute("select technique.accepter_invitation(%s)", (jeton_hash,))


def test_invitation_acceptee_avec_une_autre_adresse_refusee(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        jeton_hash = inviter(bd, org, p, "prevue@exemple.com")
    autre = creer_compte(bd, "autre@gmail.com", {"full_name": "Compte Google"})
    with (
        pytest.raises(psycopg.DatabaseError, match="invitation_autre_adresse"),
        en_tant_que(bd, autre, "autre@gmail.com"),
    ):
        bd.execute("select technique.accepter_invitation(%s)", (jeton_hash,))
    assert (
        bd.execute(
            "select count(*) as n from membres where utilisateur_id = %s", (autre,)
        ).fetchone()["n"]
        == 0
    )


def test_pas_deux_invitations_en_attente_pour_la_meme_adresse(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    with en_tant_que(bd, p, "p@exemple.com"):
        inviter(bd, org, p, "x@exemple.com")
    with pytest.raises(errors.UniqueViolation), en_tant_que(bd, p, "p@exemple.com"):
        inviter(bd, org, p, "X@exemple.com")


def test_modifie_le_mis_a_jour_tout_seul(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    avant = bd.execute("select modifie_le from organisations where id = %s", (org,)).fetchone()
    with en_tant_que(bd, p, "p@exemple.com"):
        bd.execute("update organisations set nom = 'Nouveau nom' where id = %s", (org,))
    apres = bd.execute("select modifie_le from organisations where id = %s", (org,)).fetchone()
    assert apres["modifie_le"] > avant["modifie_le"]


def test_journal_garde_l_auteur_meme_apres_son_depart(bd: Any) -> None:
    p = creer_compte(bd, "p@exemple.com")
    adm = creer_compte(bd, "adm@exemple.com")
    org = creer_organisation(bd, p, "p@exemple.com")
    ajouter_membre(bd, org, adm, "administrateur")
    with en_tant_que(bd, adm, "adm@exemple.com"):
        bd.execute(
            "select technique.journaliser(%s, 'inviter', 'invitation', null, null, null)", (org,)
        )
    bd.execute("update membres set actif = false where utilisateur_id = %s", (adm,))
    ligne = bd.execute("select utilisateur_id from journal_audit").fetchone()
    assert ligne["utilisateur_id"] == adm
    with (
        pytest.raises(psycopg.DatabaseError, match="pas_membre"),
        en_tant_que(bd, adm, "adm@exemple.com"),
    ):
        bd.execute("select technique.journaliser(%s, 'x', 'x', null, null, null)", (org,))


def test_droits_en_base_identiques_a_droits_py(bd: Any) -> None:
    en_base = {
        (r["role"], r["droit"])
        for r in bd.execute("select role::text, droit from technique.droits_roles").fetchall()
    }
    assert en_base == droits.paires()


def test_matrice_validee() -> None:
    assert not droits.a_droit(droits.Role.LIVREUR, droits.Droit.EQUIPE_VOIR)
    assert droits.a_droit(droits.Role.CONFIRMATRICE, droits.Droit.EQUIPE_VOIR)
    assert not droits.a_droit(droits.Role.ADMINISTRATEUR, droits.Droit.ORGANISATION_SUPPRIMER)
    assert droits.a_droit(droits.Role.PROPRIETAIRE, droits.Droit.ORGANISATION_SUPPRIMER)
