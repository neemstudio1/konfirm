"""J08 : réception WhatsApp — message rangé chez le bon client, sans doublon, @lid jamais pris pour
un téléphone, numéro déconnecté signalé."""

import asyncio
from typing import Any

import psycopg
import pytest
from aide_bd import creer_compte, creer_organisation
from konfirm_db.migrer import migrer
from konfirm_integrations.whatsapp.evenements import EtatSession, telephone_de
from konfirm_integrations.whatsapp.waha import Fichier
from konfirm_workers.whatsapp import Bilan, recevoir
from psycopg.rows import dict_row

TEL = "+2250707123456"
LID = "987654321012345@lid"


class FauxWaha:
    def __init__(self) -> None:
        self.lids: dict[str, str | None] = {}
        self.fichiers: dict[str, Fichier] = {}
        self.deconnectes: list[str] = []
        self.traductions = 0

    async def statut(self, session: str) -> EtatSession | None:
        return EtatSession("WORKING", None)

    async def telephone_du_lid(self, session: str, lid: str) -> str | None:
        self.traductions += 1
        return telephone_de(self.lids.get(lid))  # comme le vrai : pn (…@c.us) → E.164

    async def telecharger(self, url: str) -> Fichier:
        return self.fichiers[url]

    async def deconnecter(self, session: str) -> None:
        self.deconnectes.append(session)


class FauxDepot:
    def __init__(self) -> None:
        self.deposes: dict[str, bytes] = {}

    async def deposer(self, chemin: str, contenu: bytes, type_mime: str) -> str:
        self.deposes[chemin] = contenu
        return chemin


class Env:
    def __init__(self, url: str) -> None:
        self.url = url
        self.waha = FauxWaha()
        self.depot = FauxDepot()
        with psycopg.connect(url, autocommit=True, row_factory=dict_row) as cx:
            uid = creer_compte(cx, "a@kola.ci")
            self.org = creer_organisation(cx, uid, "a@kola.ci")
            self.boutique = self.un(
                cx,
                "insert into boutiques (organisation_id, nom, domaine_shopify) values (%s, 'Kola',"
                " 'kola.myshopify.com') returning id",
                self.org,
            )
            produit = self.un(
                cx,
                "insert into produits (boutique_id, nom, niche_id, prix_achat)"
                " values (%s, 'Crème', 3, 2000) returning id",
                self.boutique,
            )
            self.client = self.un(
                cx,
                "insert into clients (boutique_id, telephone, nom) values (%s, %s, 'Awa')"
                " returning id",
                self.boutique,
                TEL,
            )
            self.commande = self.un(
                cx,
                "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant,"
                " recue_le, statut) values (%s, '1', %s, %s, 15000, now(), 'contactee')"
                " returning id",
                self.boutique,
                produit,
                self.client,
            )
            ligne = cx.execute(
                "insert into numeros_whatsapp (boutique_id, libelle, numero, statut)"
                " values (%s, 'Kola CI', '+2250700000099', 'connecte') returning id, session_waha",
                (self.boutique,),
            ).fetchone()
            assert ligne is not None
            self.numero, self.session = ligne["id"], ligne["session_waha"]

    @staticmethod
    def un(cx: Any, requete: str, *params: Any) -> Any:
        return cx.execute(requete, params).fetchone()["id"]

    def lignes(self, requete: str, *params: Any) -> list[dict[str, Any]]:
        with psycopg.connect(self.url, row_factory=dict_row) as cx:
            return cx.execute(requete, params).fetchall()  # type: ignore[arg-type]

    def recevoir(self, evenement: dict[str, Any], tentative: int = 0) -> Bilan:
        async def deroule() -> Bilan:
            async with await psycopg.AsyncConnection.connect(
                self.url, autocommit=True, row_factory=dict_row
            ) as cx:
                return await recevoir(cx, self.waha, self.depot, evenement, tentative)

        return asyncio.run(deroule())

    def message(self, de: str, ident: str = "m1", **payload: Any) -> dict[str, Any]:
        return {
            "id": "evt_1",
            "event": "message",
            "session": self.session,
            "payload": {"id": ident, "timestamp": 1766800000, "from": de, "fromMe": False,
                        "body": "Oui je confirme", "hasMedia": False, **payload},
        }  # fmt: skip

    def statut(self, etat: str, moi: str | None = None) -> dict[str, Any]:
        return {
            "event": "session.status",
            "session": self.session,
            "me": {"id": moi} if moi else None,
            "payload": {"status": etat},
        }

    def alertes(self) -> list[str]:
        # la cloche (J10) ; triées par nom : deux alertes d'une même transaction ont la même heure
        return sorted(r["type"] for r in self.lignes("select type from alertes"))


@pytest.fixture
def env(url_bd: str) -> Env:
    migrer(url_bd)
    return Env(url_bd)


def test_message_range_chez_le_bon_client_et_sa_commande(env: Env) -> None:
    assert env.recevoir(env.message("2250707123456@c.us")).resultat == "message"
    conv = env.lignes("select * from conversations")
    assert len(conv) == 1
    assert (conv[0]["client_id"], conv[0]["numero_id"], conv[0]["commande_id"]) == (
        env.client,
        env.numero,
        env.commande,
    )
    assert conv[0]["non_lu"] and conv[0]["dernier_message_le"] is not None
    msg = env.lignes("select * from messages")[0]
    assert (msg["auteur"], msg["type"], msg["contenu"], msg["ref_externe"]) == (
        "client",
        "texte",
        "Oui je confirme",
        "m1",
    )
    assert msg["cle_idempotence"] == f"waha:{env.session}:m1"
    assert len(env.lignes("select id from clients")) == 1  # pas de doublon


def test_webhook_rejoue_ne_cree_pas_deux_messages(env: Env) -> None:
    evenement = env.message("2250707123456@c.us")
    assert env.recevoir(evenement).resultat == "message"
    assert env.recevoir(evenement).resultat == "doublon"
    assert len(env.lignes("select id from messages")) == 1
    # un deuxième message du même client : même conversation
    assert env.recevoir(env.message("2250707123456@c.us", "m2")).resultat == "message"
    assert len(env.lignes("select id from conversations")) == 1
    assert len(env.lignes("select id from messages")) == 2


def test_identifiant_cache_rattache_au_bon_client_sans_doublon(env: Env) -> None:
    env.waha.lids[LID] = "2250707123456@c.us"
    assert env.recevoir(env.message(LID)).resultat == "message"
    clients = env.lignes("select id, telephone, wa_lid from clients")
    assert clients == [{"id": env.client, "telephone": TEL, "wa_lid": LID}]
    # la fois suivante, le client est retrouvé par wa_lid, sans redemander à WAHA
    assert env.recevoir(env.message(LID, "m2")).resultat == "message"
    assert env.waha.traductions == 1
    assert len(env.lignes("select id from clients")) == 1
    assert len(env.lignes("select id from conversations")) == 1


def test_identifiant_cache_inconnu_message_en_attente_et_alerte(env: Env) -> None:
    env.waha.lids[LID] = None  # WAHA ne connaît pas encore le téléphone
    bilan = env.recevoir(env.message(LID))
    assert bilan.resultat == "en_attente"
    assert len(env.lignes("select id from clients")) == 1  # aucun client créé
    assert env.lignes("select id from messages") == []
    assert env.alertes() == ["whatsapp_lid_inconnu"]
    # nouvel essai plus tard : pas de deuxième alerte ; WAHA le connaît enfin
    assert env.recevoir(env.message(LID), tentative=1).resultat == "en_attente"
    assert env.alertes() == ["whatsapp_lid_inconnu"]
    env.waha.lids[LID] = "2250707123456@c.us"
    assert env.recevoir(env.message(LID), tentative=2).resultat == "message"
    assert env.lignes("select wa_lid from clients") == [{"wa_lid": LID}]


def test_inconnu_qui_ecrit_le_premier_devient_client(env: Env) -> None:
    assert env.recevoir(env.message("2250101010101@c.us")).resultat == "message"
    nouveau = env.lignes("select id from clients where telephone = '+2250101010101'")
    assert len(nouveau) == 1
    requete = "select commande_id from conversations where client_id = %s"
    conv = env.lignes(requete, nouveau[0]["id"])
    assert conv == [{"commande_id": None}]


def test_ignore_groupes_et_messages_envoyes_par_soi(env: Env) -> None:
    assert env.recevoir(env.message("120363000000000000@g.us")).resultat == "ignore"
    assert env.recevoir(env.message("2250707123456@c.us", fromMe=True)).resultat == "ignore"
    assert env.recevoir({**env.message(TEL), "session": "kinconnue"}).resultat == "ignore"
    assert env.lignes("select id from messages") == []


def depuis_le_telephone(env: Env, ident: str, vers: str = "2250707123456@c.us") -> dict[str, Any]:
    evenement = env.message(
        "2250700000099@c.us", ident, fromMe=True, to=vers, body="Je te rappelle"
    )
    return {**evenement, "event": "message.any"}


def test_reponse_ecrite_depuis_le_telephone_affichee_et_agent_se_tait(env: Env) -> None:
    assert env.recevoir(env.message("2250707123456@c.us")).resultat == "message"
    assert env.recevoir(depuis_le_telephone(env, "true_m2")).resultat == "message"
    assert env.recevoir(depuis_le_telephone(env, "true_m2")).resultat == "doublon"
    dernier = env.lignes(
        "select auteur::text, contenu, statut_envoi, envoye_le is not null as parti"
        " from messages where auteur = 'humain'"
    )
    assert dernier == [
        {"auteur": "humain", "contenu": "Je te rappelle", "statut_envoi": "envoye", "parti": True}
    ]
    assert env.lignes("select reprise_en_main from conversations") == [{"reprise_en_main": True}]


def test_echo_de_nos_envois_et_discussions_personnelles_ignores(env: Env) -> None:
    assert env.recevoir(env.message("2250707123456@c.us")).resultat == "message"
    # Un message envoyé par Konfirm revient en écho : déjà là (identifiant WAHA rangé).
    with psycopg.connect(env.url, autocommit=True) as cx:
        cx.execute(
            "insert into messages (conversation_id, auteur, type, contenu, statut_envoi,"
            " envoye_le, ref_externe, cle_idempotence) select id, 'agent', 'texte', 'Bonjour',"
            " 'envoye', now(), 'true_a', 'k1' from conversations"
        )
        # … ou pendant l'envoi, avant que l'identifiant soit rangé.
        cx.execute(
            "insert into messages (conversation_id, auteur, type, contenu, statut_envoi,"
            " cle_idempotence) select id, 'agent', 'texte', 'Tu confirmes ?', 'en_file', 'k2'"
            " from conversations"
        )
        cx.execute(
            "insert into file_envoi (message_id, envoyer_apres, derniere_erreur)"
            " select id, now(), 'envoi_commence' from messages where cle_idempotence = 'k2'"
        )
    assert env.recevoir(depuis_le_telephone(env, "true_a")).resultat == "doublon"
    assert env.recevoir(depuis_le_telephone(env, "true_b")).resultat == "doublon"
    # Une discussion personnelle du téléphone n'entre pas dans Konfirm.
    personnel = depuis_le_telephone(env, "true_c", "2250101010101@c.us")
    assert env.recevoir(personnel).resultat == "ignore"
    assert env.lignes("select count(*) as n from messages where auteur = 'humain'") == [{"n": 0}]
    assert len(env.lignes("select id from clients")) == 1
    assert env.lignes("select reprise_en_main from conversations") == [{"reprise_en_main": False}]


def test_deux_messages_du_meme_client_en_meme_temps_ranges_sans_erreur(env: Env) -> None:
    # Le worker mène plusieurs tâches à la fois : un client écrit deux messages d'affilée.
    async def deux() -> list[Bilan]:
        async def un(ident: str) -> Bilan:
            async with await psycopg.AsyncConnection.connect(
                env.url, autocommit=True, row_factory=dict_row
            ) as cx:
                return await recevoir(
                    cx, env.waha, env.depot, env.message(TEL[1:] + "@c.us", ident)
                )

        return list(await asyncio.gather(un("m1"), un("m2")))

    assert [b.resultat for b in asyncio.run(deux())] == ["message", "message"]
    assert len(env.lignes("select id from messages")) == 2
    assert len(env.lignes("select id from conversations")) == 1
    assert len(env.lignes("select id from clients")) == 1


def test_vocal_et_position(env: Env) -> None:
    url = "http://waha:3000/api/files/kola/m9.oga"
    env.waha.fichiers[url] = Fichier(b"OggS...", "audio/ogg")
    vocal = env.message(
        "2250707123456@c.us", "m9", body="", hasMedia=True,
        media={"url": url, "mimetype": "audio/ogg; codecs=opus"},
    )  # fmt: skip
    assert env.recevoir(vocal).resultat == "message"
    chemin = f"{env.boutique}/{env.numero}/m9.ogg"
    assert env.depot.deposes == {chemin: b"OggS..."}
    position = env.message(
        "2250707123456@c.us", "m10", body="", location={"latitude": 5.3364, "longitude": -4.0267}
    )
    assert env.recevoir(position).resultat == "message"
    rangs = env.lignes(
        "select type, contenu, latitude, longitude from messages order by cree_le, type"
    )
    assert [(r["type"], r["contenu"]) for r in rangs] == [("position", None), ("vocal", chemin)]
    assert float(rangs[0]["latitude"]) == 5.3364 and float(rangs[0]["longitude"]) == -4.0267


def test_numero_deconnecte_passe_deconnecte_et_alerte(env: Env) -> None:
    assert env.recevoir(env.statut("FAILED")).resultat == "statut"
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "deconnecte"}]
    # J09 : FAILED = arrêt immédiat, jusqu'à une intervention
    assert env.alertes() == ["whatsapp_arret", "whatsapp_deconnecte"]
    # reconnecté : connecté de nouveau, sans alerte de plus
    assert env.recevoir(env.statut("WORKING", "2250700000099@c.us")).resultat == "statut"
    n = env.lignes("select statut, connecte_le from numeros_whatsapp")[0]
    assert n["statut"] == "connecte" and n["connecte_le"] is not None
    # arrêté alors qu'il était en attente du scan : déconnecté, sans alerte
    with psycopg.connect(env.url, autocommit=True) as cx:
        cx.execute("update numeros_whatsapp set statut = 'en_attente'")
    env.recevoir(env.statut("STOPPED"))
    assert env.alertes() == ["whatsapp_arret", "whatsapp_deconnecte"]


def test_mauvais_numero_scanne_coupe_tout_de_suite(env: Env) -> None:
    env.recevoir(env.statut("WORKING", "2250799999999@c.us"))
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "deconnecte"}]
    assert env.alertes() == ["whatsapp_mauvais_numero"]
    assert env.waha.deconnectes == [env.session]


def test_passkey_comptee(env: Env) -> None:
    env.recevoir(env.statut("PASSKEY_REQUIRED"))
    env.recevoir(env.statut("PASSKEY_REQUIRED"))
    # une seule alerte ouverte dans la cloche, qui compte les demandes (J10)
    assert env.alertes() == ["whatsapp_passkey"]
    assert env.lignes("select details from alertes")[0]["details"]["fois"] == 2
    assert env.lignes("select statut from numeros_whatsapp") == [{"statut": "connecte"}]
