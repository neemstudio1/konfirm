from pathlib import Path

import psycopg
import pytest
from konfirm_db.migrer import ErreurMigration, migrer


def test_socle_et_relance_sans_effet(url_bd: str) -> None:
    assert migrer(url_bd) == [
        "0001_socle.sql",
        "0002_file_de_taches.sql",
        "0003_comptes.sql",
        "0004_configuration.sql",
        "0005_marches_identifiant.sql",
        "0006_commandes.sql",
        "0007_reception_commandes.sql",
        "0008_historique_clients.sql",
        "0009_pays_du_monde.sql",
        "0010_suivi_commandes.sql",
        "0011_whatsapp.sql",
        "0012_envoi.sql",
        "0013_alertes_relances.sql",
        "0014_regles_envoi_janvier.sql",
        "0015_supprimer_numero.sql",
        "0016_envoi_par_etapes.sql",
        "0017_numeros_benin.sql",
    ]
    assert migrer(url_bd) == []
    with psycopg.connect(url_bd) as cx:
        niches = cx.execute("select id, nom from niches order by id").fetchall()
        types = cx.execute(
            "select count(*) from pg_type"
            " where typtype = 'e' and typnamespace = 'public'::regnamespace"
        ).fetchone()
        tables = cx.execute(
            "select tablename, rowsecurity from pg_tables where schemaname = 'public'"
        ).fetchall()
    assert [n[0] for n in niches] == list(range(1, 28))
    assert niches[0][1] == "Auto et Moto"
    assert niches[26][1] == "Énergie et Autonomie"
    assert types == (16,)
    # rien de technique dans le schéma exposé, et la RLS partout
    assert sorted(t[0] for t in tables) == [
        "agences",
        "alertes",
        "boutique_marches",
        "boutiques",
        "clients",
        "commandes",
        "comptes_tresorerie",
        "conversations",
        "couts_marche",
        "file_envoi",
        "historique_commandes_jour",
        "historique_statuts",
        "imports_shopify",
        "invitations",
        "journal_audit",
        "lignes_commande",
        "liste_noire",
        "marches",
        "membres",
        "messages",
        "modeles_message",
        "niches",
        "notes_commande",
        "numeros_whatsapp",
        "objectifs",
        "organisations",
        "produits",
        "reglages",
        "relances_planifiees",
        "restrictions_numero",
        "signalements_liste_noire",
        "transitaires",
        "utilisateurs",
        "webhooks_recus",
    ]
    assert all(t[1] for t in tables)


def test_droits_sur_les_niches(url_bd: str) -> None:
    migrer(url_bd)
    with psycopg.connect(url_bd, autocommit=True) as cx:
        cx.execute("set role authenticated")
        assert cx.execute("select count(*) from niches").fetchone() == (27,)
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            cx.execute("delete from niches")
        cx.execute("set role anon")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            cx.execute("select * from niches")


def test_refuse_une_migration_modifiee(url_bd: str, tmp_path: Path) -> None:
    fichier = tmp_path / "0001_a.sql"
    fichier.write_text("create table a (id int)", encoding="utf-8")
    migrer(url_bd, tmp_path)
    fichier.write_text("create table a (id bigint)", encoding="utf-8")
    with pytest.raises(ErreurMigration):
        migrer(url_bd, tmp_path)


def test_une_migration_en_erreur_est_annulee(url_bd: str, tmp_path: Path) -> None:
    (tmp_path / "0001_a.sql").write_text("create table a (id int); select 1/0", encoding="utf-8")
    with pytest.raises(psycopg.Error):
        migrer(url_bd, tmp_path)
    with psycopg.connect(url_bd) as cx:
        assert cx.execute("select to_regclass('a')").fetchone() == (None,)


def test_message_d_erreur_sans_mot_de_passe() -> None:
    from konfirm_db.migrer import masquer

    secret = "Faux" + "Secret123"  # en morceaux : ce n'est pas un vrai mot de passe
    for url in (
        "postgresql://postgres.abc:" + secret + "@hote.supabase.com:5432/postgres",
        "postgresql+asyncpg:://u:" + secret + "@h:5432/p",
    ):
        texte = f'missing "=" after "{url}" in connection info string'
        assert secret not in masquer(texte, url)
