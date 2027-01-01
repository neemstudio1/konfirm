"""J10 : STOP, « pas commandé », reprise humaine, rappel et relance, transcription, cloche.

STOP → plus aucun envoi, sur tous les numéros ; reprise humaine → l'agent ne répond plus ;
règles du 1er janv. 2027 : jamais répondu → un seul message, puis « À traiter » après 4 h ;
a répondu puis s'est tu → une relance 2 h après son dernier message.
"""

import random
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import psycopg
import pytest
from konfirm_db.migrer import migrer
from konfirm_integrations.transcription import Transcription
from konfirm_integrations.whatsapp.waha import Fichier
from konfirm_workers import envoi, suivi
from konfirm_workers.whatsapp import recevoir
from test_envoi import ABIDJAN, T0, TEXTE, Env

MAINTENANT = datetime.now(UTC)


@pytest.fixture
def env(url_bd: str) -> Env:
    migrer(url_bd)
    return Env(url_bd)


def message_client(env: Env, tel: str, texte: str, ident: str, **payload: Any) -> dict[str, Any]:
    return {
        "event": "message",
        "session": env.session,
        "payload": {"id": ident, "timestamp": int(MAINTENANT.timestamp()),
                    "from": f"{tel.lstrip('+')}@c.us", "fromMe": False, "body": texte,
                    "hasMedia": False, **payload},
    }  # fmt: skip


def recu(env: Env, evenement: dict[str, Any], waha: Any = None, transcripteur: Any = None) -> str:
    return env.avec_cx(
        lambda cx: recevoir(cx, waha, None, evenement, transcripteur=transcripteur)
    ).resultat


def envoyer_tout(env: Env, message_id: str) -> None:
    """Marque un message en file comme parti à son heure (sans passer par WAHA)."""
    env.executer(
        "update messages m set statut_envoi = 'envoye', envoye_le = f.envoyer_apres"
        " from file_envoi f where f.message_id = m.id and m.id = %s",
        message_id,
    )
    env.executer("delete from file_envoi where message_id = %s", message_id)


# --- STOP -------------------------------------------------------------------------------------


def test_stop_coupe_tout_sur_tous_les_numeros(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None
    # le même client dans une autre boutique du marchand, avec son propre numéro et un message
    with psycopg.connect(env.url, autocommit=True) as cx:
        b2 = cx.execute(
            "insert into boutiques (organisation_id, nom, domaine_shopify) values (%s, 'Lumio',"
            " 'lumio.myshopify.com') returning id",
            (env.org,),
        ).fetchone()[0]  # type: ignore[index]
        cx.execute(
            "insert into boutique_marches select %s, marche_id from boutique_marches"
            " where boutique_id = %s",
            (b2, env.boutique),
        )
        n2 = cx.execute(
            "insert into numeros_whatsapp (boutique_id, libelle, numero, statut, chauffe_depuis,"
            " palier) values (%s, 'Lumio', '+2250700000055', 'connecte', %s, 7) returning id",
            (b2, T0 - timedelta(days=90)),
        ).fetchone()[0]  # type: ignore[index]
        double = cx.execute(
            "insert into clients (boutique_id, telephone) values (%s, '+2250701000001')"
            " returning id",
            (b2,),
        ).fetchone()[0]  # type: ignore[index]
        conv2 = cx.execute(
            "insert into conversations (client_id, numero_id) values (%s, %s) returning id",
            (double, n2),
        ).fetchone()[0]  # type: ignore[index]
        m2 = cx.execute(
            "insert into messages (conversation_id, auteur, contenu, statut_envoi,"
            " cle_idempotence) values (%s, 'agent', 'Bonjour de Lumio', 'en_file', 'envoi:x:-:1')"
            " returning id",
            (conv2,),
        ).fetchone()[0]  # type: ignore[index]
        cx.execute("insert into file_envoi (message_id, envoyer_apres) values (%s, now())", (m2,))

    assert recu(env, message_client(env, "+2250701000001", "STOP", "m1")) == "message"

    clients = env.lignes("select stop, stop_le from clients where telephone = '+2250701000001'")
    assert len(clients) == 2 and all(c["stop"] and c["stop_le"] for c in clients)
    # plus rien en file pour lui, sur aucun numéro… sauf un seul message d'excuse (règle 44)
    reste = env.lignes(
        "select m.cle_idempotence from file_envoi f join messages m on m.id = f.message_id"
    )
    assert [r["cle_idempotence"].split(":")[1] for r in reste] == ["excuse"]
    statuts = {
        r["id"]: r["statut_envoi"] for r in env.lignes("select id, statut_envoi from messages")
    }
    assert statuts[UUID(p.message_id)] == statuts[m2] == "echec"
    # et plus jamais rien : ni nouveau message automatique, ni seconde excuse
    assert env.programmer(client, commande, "Bonjour, tu es là ?", reference="2").refus
    assert env.programmer(client, commande, "Pardon.", usage="excuse", reference="3").refus
    # un humain non plus ne peut plus lui écrire
    humain = env.avec_cx(
        lambda cx: envoi.programmer(
            cx, boutique_id=env.boutique, client_id=client, usage="humain", texte="Ok",
            reference="h", auteur="humain", maintenant=MAINTENANT,
        )
    )  # fmt: skip
    assert humain.refus == "regle_44"


def test_pas_commande_plus_rien_et_commande_annulee(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None
    assert recu(env, message_client(env, "+2250701000001", "Je n'ai jamais commandé ça", "m1"))
    o = env.lignes("select statut::text, motif from commandes where id = %s", commande)[0]
    assert (o["statut"], o["motif"]) == ("annulee", "pas_commande")
    assert env.lignes("select id from file_envoi") == []  # pas même une excuse (règle 45)
    par = env.lignes("select par::text from historique_statuts where nouveau = 'annulee'")
    assert par == [{"par": "agent"}]


# --- Reprise en main --------------------------------------------------------------------------


def test_reprise_humaine_l_agent_se_tait(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None and p.envoyer_apres is not None
    conv = env.lignes("select id from conversations")[0]["id"]
    env.executer("update conversations set reprise_en_main = true where id = %s", conv)
    # le message de l'agent déjà en file ne part pas, et l'agent ne peut plus en mettre
    assert env.envoyer(p.envoyer_apres).resultat == "refuse"
    assert env.waha.appels == []
    agent = env.programmer(client, commande, "Tu confirmes ?", usage="reponse", reference="2")
    assert agent.refus == "reprise_en_main"
    # le client écrit : la conversation attend un humain (cloche)
    assert recu(env, message_client(env, "+2250701000001", "Allô ?", "m1")) == "message"
    alerte = env.lignes("select type, objet_id, reglee_le from alertes")
    assert alerte == [{"type": "humain_requis", "objet_id": conv, "reglee_le": None}]
    # l'humain répond : par la même file anti-blocage
    humain = env.avec_cx(
        lambda cx: envoi.programmer(
            cx, boutique_id=env.boutique, client_id=client, conversation_id=conv,
            commande_id=commande, usage="humain", texte="Bonjour, c'est Awa de Kola.",
            reference="h1", auteur="humain", maintenant=MAINTENANT,
        )
    )  # fmt: skip
    assert humain.message_id is not None and humain.envoyer_apres is not None
    a = env.envoyer(humain.envoyer_apres)
    assert a.resultat == "envoye" and env.waha.envoyes[-1][1] == "Bonjour, c'est Awa de Kola."


# --- Relance, passage à un humain (règles 37 à 41) ---------------------------------------------


def test_jamais_repondu_aucune_relance_a_traiter_apres_4_h(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None and p.envoyer_apres is not None
    envoyer_tout(env, p.message_id)
    parti = p.envoyer_apres
    # 39-40 : pas de relance ; 4 h après, « À traiter » et appel par une personne
    assert env.avec_cx(lambda cx: suivi.planifier_suivi(cx, p.message_id, parti)) == "humain_4h"
    r = env.lignes("select type, prevue_a from relances_planifiees")[0]
    assert (r["type"], r["prevue_a"]) == ("humain_4h", parti + timedelta(hours=4))
    # 37 : aucun autre message WhatsApp à ce client
    deuxieme = env.programmer(
        client, commande, "Bonjour Awa, tu es là ?", usage="suivi", reference="2",
        maintenant=parti + timedelta(hours=1),
    )  # fmt: skip
    assert deuxieme.refus == "regle_37"
    tot = env.avec_cx(lambda cx: suivi.relancer_dues(cx, r["prevue_a"] - timedelta(minutes=1)))
    assert tot == {"envoyees": 0, "annulees": 0, "a_traiter": 0}
    bilan = env.avec_cx(lambda cx: suivi.relancer_dues(cx, r["prevue_a"]))
    assert bilan == {"envoyees": 0, "annulees": 0, "a_traiter": 1}
    o = env.lignes("select statut::text, motif from commandes where id = %s", commande)[0]
    assert (o["statut"], o["motif"]) == ("a_traiter", "pas_reponse")
    assert [a["type"] for a in env.lignes("select type from alertes")] == ["humain_requis"]
    assert env.lignes("select id from messages where cle_idempotence like 'envoi:relance:%%'") == []
    # une seule fois
    env.avec_cx(lambda cx: suivi.relancer_dues(cx, r["prevue_a"] + timedelta(hours=1)))
    assert len(env.lignes("select id from historique_statuts where nouveau = 'a_traiter'")) == 1


def test_a_repondu_puis_s_est_tu_une_relance_2_h_apres_son_message(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None and p.envoyer_apres is not None
    envoyer_tout(env, p.message_id)
    conv = env.lignes("select id from conversations")[0]["id"]
    ecrit = p.envoyer_apres + timedelta(minutes=2)
    env.executer(
        "insert into messages (conversation_id, auteur, contenu, cree_le)"
        " values (%s, 'client', 'Oui, c''est combien la livraison ?', %s)",
        conv,
        ecrit,
    )
    reponse = env.programmer(
        client, commande, "La livraison est offerte à Abidjan.", usage="reponse", reference="2",
        maintenant=ecrit + timedelta(minutes=1),
    )  # fmt: skip
    assert reponse.message_id is not None
    envoyer_tout(env, reponse.message_id)
    a = ecrit + timedelta(minutes=2)
    assert env.avec_cx(lambda cx: suivi.planifier_suivi(cx, reponse.message_id, a)) == "relance"
    r = env.lignes("select type, prevue_a from relances_planifiees")[0]
    assert (r["type"], r["prevue_a"]) == ("relance", ecrit + timedelta(hours=2))  # 41b
    bilan = env.avec_cx(lambda cx: suivi.relancer_dues(cx, r["prevue_a"], random.Random(1)))
    assert bilan == {"envoyees": 1, "annulees": 0, "a_traiter": 0}
    relance = env.lignes(
        "select id, contenu from messages where cle_idempotence like 'envoi:relance:%%'"
    )[0]
    assert "Awa" in relance["contenu"]
    # la relance part, sans réponse : 4 h après, « À traiter » et appel (41f)
    envoyer_tout(env, relance["id"])
    quand = env.lignes("select envoye_le from messages where id = %s", relance["id"])[0]
    assert (
        env.avec_cx(lambda cx: suivi.planifier_suivi(cx, relance["id"], quand["envoye_le"]))
        == "humain_4h"
    )
    # et pas de 2e relance tant qu'il n'a pas répondu (38)
    encore = env.programmer(
        client, commande, "Awa, tu as pu voir ?", usage="relance", reference="r2",
        maintenant=quand["envoye_le"] + timedelta(hours=3),
    )  # fmt: skip
    assert encore.refus == "regle_38"


def test_relance_annulee_si_le_client_repond(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None and p.envoyer_apres is not None
    envoyer_tout(env, p.message_id)
    env.avec_cx(lambda cx: suivi.planifier_suivi(cx, p.message_id, p.envoyer_apres))
    # le client répond avant les 4 h : plus personne n'a à l'appeler
    assert recu(env, message_client(env, "+2250701000001", "D'accord pour demain", "m9"))
    assert env.lignes("select annulee_le is not null as a from relances_planifiees") == [
        {"a": True}
    ]


def test_report_au_jour_demande(env: Env) -> None:
    client, commande = env.client(1)
    jeudi = datetime(2027, 1, 7, 15, 0, tzinfo=UTC)
    prevue = env.avec_cx(lambda cx: suivi.planifier_report(cx, commande, jeudi, T0))
    assert prevue.astimezone(ABIDJAN) == datetime(2027, 1, 7, 9, 0, tzinfo=ABIDJAN)
    second = env.avec_cx(lambda cx: suivi.planifier_report(cx, commande, jeudi, T0))
    etapes = env.lignes("select etape from relances_planifiees order by etape")
    assert [e["etape"] for e in etapes] == [1, 2] and second == prevue


# --- Vocal transcrit, plafond, cloche ---------------------------------------------------------


class FauxWaha:
    async def telecharger(self, url: str) -> Fichier:
        return Fichier(b"OggS", "audio/ogg")

    async def telephone_du_lid(self, session: str, lid: str) -> str | None:
        return None


class FauxTranscripteur:
    def __init__(self) -> None:
        self.appels = 0

    async def transcrire(self, contenu: bytes, type_mime: str, nom: str) -> Transcription:
        self.appels += 1
        return Transcription("Stop, ne m'écrivez plus", 7)


def test_vocal_transcrit_puis_compris_et_plafond(env: Env) -> None:
    client, _ = env.client(1)
    vocal = {"hasMedia": True, "media": {"url": "http://waha:3000/api/files/k/v.oga",
                                         "mimetype": "audio/ogg; codecs=opus"}}  # fmt: skip
    transcripteur = FauxTranscripteur()
    recu(env, message_client(env, "+2250701000001", "", "v1", **vocal), FauxWaha(), transcripteur)
    m = env.lignes("select type, transcription, duree_s from messages where auteur = 'client'")[0]
    assert (m["type"], m["transcription"], m["duree_s"]) == ("vocal", "Stop, ne m'écrivez plus", 7)
    # le STOP dit à voix haute coupe aussi
    assert env.lignes("select stop from clients where id = %s", client) == [{"stop": True}]
    # plafond atteint (0 minute) : plus de transcription, une alerte dans la cloche
    env.executer(
        "insert into reglages (organisation_id, transcription_minutes_jour) values (%s, 0)"
        " on conflict (organisation_id) do update set transcription_minutes_jour = 0",
        env.org,
    )
    recu(env, message_client(env, "+2250701000001", "", "v2", **vocal), FauxWaha(), transcripteur)
    assert transcripteur.appels == 1
    assert "transcription_plafond" in [a["type"] for a in env.lignes("select type from alertes")]


def test_alerte_deconnexion_reglee_a_la_reconnexion(env: Env) -> None:
    def statut(etat: str, moi: str | None = None) -> None:
        evenement = {"event": "session.status", "session": env.session,
                     "me": {"id": moi} if moi else None, "payload": {"status": etat}}  # fmt: skip
        env.avec_cx(lambda cx: recevoir(cx, None, None, evenement))

    statut("STOPPED")
    assert env.lignes("select type, reglee_le from alertes") == [
        {"type": "whatsapp_deconnecte", "reglee_le": None}
    ]
    statut("STOPPED")  # une seule alerte ouverte à la fois
    assert len(env.lignes("select id from alertes")) == 1
    statut("WORKING", "2250700000099@c.us")
    assert env.lignes("select reglee_le is not null as r from alertes") == [{"r": True}]


def test_annulations_en_serie_dans_la_cloche(env: Env) -> None:
    from konfirm_db.commandes import changer_statut

    commandes = [env.client(10 + i)[1] for i in range(5)]

    async def annuler(cx: Any) -> int:
        async with cx.transaction():
            await changer_statut(cx, commandes, "annulee", "change_avis", "humain")
        return await suivi.annulations_en_serie(cx, datetime.now(UTC))

    assert env.avec_cx(annuler) == 1
    alerte = env.lignes("select type, gravite::text, details from alertes")[0]
    assert (alerte["type"], alerte["gravite"], alerte["details"]["nombre"]) == (
        "annulations_en_serie", "important", 5,
    )  # fmt: skip
