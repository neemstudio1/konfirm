"""J09 : envoi WhatsApp protégé, sur une vraie base de test et une horloge simulée.

Coupure réseau pendant l'envoi : aucun doublon. Nouveau numéro : aucun nouveau client avant J+3.
Aucun envoi à 22 h chez le client. 401 : arrêt immédiat. 463 / 475 : plus de nouveaux clients,
sans redémarrer la session. 20 messages prévus : espacés, de 8 h à 21 h, aucun texte identique.
"""

import asyncio
import random
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any, TypeVar
from zoneinfo import ZoneInfo

import psycopg
import pytest
from aide_bd import creer_compte, creer_organisation
from konfirm_db.migrer import migrer
from konfirm_integrations.whatsapp import Limites
from konfirm_integrations.whatsapp.waha import EchecWaha
from konfirm_workers import envoi
from konfirm_workers.whatsapp import recevoir
from psycopg.rows import dict_row

T0 = datetime(2027, 1, 5, 10, 0, tzinfo=UTC)  # un mardi, 10 h à Abidjan (UTC+0)
ABIDJAN = ZoneInfo("Africa/Abidjan")
R = TypeVar("R")


class FauxExpediteur:
    """WAHA simulé : garde la trace des appels, peut échouer à l'envoi."""

    def __init__(self) -> None:
        self.appels: list[str] = []
        self.envoyes: list[tuple[str, str]] = []
        self.erreur: EchecWaha | None = None
        self.limites_lues: Limites | None = None

    async def envoyer(self, session: str, destinataire: str, texte: str) -> str:
        self.appels.append("envoi")
        if self.erreur is not None:
            raise self.erreur
        self.envoyes.append((destinataire, texte))
        return f"true_{destinataire}_{len(self.envoyes)}"

    async def vu(self, session: str, destinataire: str) -> None:
        self.appels.append("vu")

    async def ecrire(self, session: str, destinataire: str, en_cours: bool) -> None:
        self.appels.append("ecrit" if en_cours else "arret_ecrit")

    async def presence(self, session: str, en_ligne: bool) -> None:
        self.appels.append("en_ligne" if en_ligne else "hors_ligne")

    async def limites(self, session: str) -> Limites | None:
        return self.limites_lues


class Env:
    def __init__(self, url: str) -> None:
        self.url = url
        self.waha = FauxExpediteur()
        self.attentes: list[float] = []  # attentes sur place (2 s au plus)
        self.etapes: list[datetime] = []  # heures des passages d'un envoi
        with psycopg.connect(url, autocommit=True, row_factory=dict_row) as cx:
            uid = creer_compte(cx, "a@kola.ci")
            self.org = creer_organisation(cx, uid, "a@kola.ci")
            self.boutique = self.un(
                cx,
                "insert into boutiques (organisation_id, nom, domaine_shopify)"
                " values (%s, 'Kola', 'kola.myshopify.com') returning id",
                self.org,
            )
            marche = self.un(
                cx,
                "insert into marches (organisation_id, code, nom, fuseau, indicatif)"
                " values (%s, 'CI', 'Côte d''Ivoire', 'Africa/Abidjan', '+225') returning id",
                self.org,
            )
            cx.execute("insert into boutique_marches values (%s, %s)", (self.boutique, marche))
            self.produit = self.un(
                cx,
                "insert into produits (boutique_id, nom, niche_id, prix_achat)"
                " values (%s, 'Crème', 3, 2000) returning id",
                self.boutique,
            )
        self.numero, self.session = self.ajouter_numero("+2250700000099", age_jours=90, palier=7)

    @staticmethod
    def un(cx: Any, requete: str, *params: Any) -> Any:
        return cx.execute(requete, params).fetchone()["id"]

    def ajouter_numero(
        self, numero: str, age_jours: float, palier: int, statut: str = "connecte"
    ) -> tuple[Any, str]:
        with psycopg.connect(self.url, autocommit=True, row_factory=dict_row) as cx:
            ligne = cx.execute(
                "insert into numeros_whatsapp (boutique_id, libelle, numero, statut,"
                " chauffe_depuis, palier, connecte_le) values (%s, %s, %s, %s, %s, %s, %s)"
                " returning id, session_waha",
                (
                    self.boutique,
                    f"Kola {numero[-2:]}",
                    numero,
                    statut,
                    T0 - timedelta(days=age_jours),
                    palier,
                    T0 - timedelta(days=age_jours),
                ),
            ).fetchone()
        assert ligne is not None
        return ligne["id"], ligne["session_waha"]

    def client(self, rang: int, recue_il_y_a: timedelta = timedelta(hours=1)) -> tuple[Any, Any]:
        """Un client et sa commande."""
        with psycopg.connect(self.url, autocommit=True, row_factory=dict_row) as cx:
            client = self.un(
                cx,
                "insert into clients (boutique_id, telephone, nom) values (%s, %s, 'Awa')"
                " returning id",
                self.boutique,
                f"+22507010{rang:05d}",
            )
            commande = self.un(
                cx,
                "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant,"
                " recue_le, statut) values (%s, %s, %s, %s, 15000, %s, 'nouvelle') returning id",
                self.boutique,
                str(rang),
                self.produit,
                client,
                T0 - recue_il_y_a,
            )
        return client, commande

    def lignes(self, requete: str, *params: Any) -> list[dict[str, Any]]:
        with psycopg.connect(self.url, row_factory=dict_row) as cx:
            return cx.execute(requete, params).fetchall()  # type: ignore[arg-type]

    def executer(self, requete: str, *params: Any) -> None:
        with psycopg.connect(self.url, autocommit=True) as cx:
            cx.execute(requete, params)  # type: ignore[arg-type]

    def avec_cx(self, action: Callable[[Any], Awaitable[R]]) -> R:
        async def deroule() -> R:
            async with await psycopg.AsyncConnection.connect(
                self.url, autocommit=True, row_factory=dict_row
            ) as cx:
                return await action(cx)

        return asyncio.run(deroule())

    def programmer(
        self,
        client: Any,
        commande: Any,
        texte: str,
        usage: str = "premier_contact",
        reference: str = "1",
        maintenant: datetime = T0,
        graine: int = 1,
    ) -> envoi.Programme:
        return self.avec_cx(
            lambda cx: envoi.programmer(
                cx,
                boutique_id=self.boutique,
                client_id=client,
                commande_id=commande,
                usage=usage,
                texte=texte,
                reference=reference,
                maintenant=maintenant,
                alea=random.Random(graine),
            )
        )

    def etape(self, maintenant: datetime, actif: bool = True, numero: Any = None) -> envoi.Resultat:
        """Un seul passage de la tâche d'envoi, comme le worker le fait."""

        async def dormir(secondes: float) -> None:
            self.attentes.append(secondes)  # horloge simulée : on n'attend jamais

        return self.avec_cx(
            lambda cx: envoi.envoyer_suivant(
                cx,
                self.waha,
                numero or self.numero,
                maintenant,
                actif=actif,
                alea=random.Random(3),
                dormir=dormir,
            )
        )

    def envoyer(
        self, maintenant: datetime, actif: bool = True, numero: Any = None
    ) -> envoi.Resultat:
        """Tous les passages d'un envoi, chacun à l'heure de son étape (horloge simulée), puis
        le « hors ligne » qui le suit s'il tombe avant le message suivant."""
        r = self.etape(maintenant, actif, numero)
        self.etapes = [maintenant]
        while r.resultat == "en_cours" and r.prochain is not None:
            self.etapes.append(r.prochain)
            r = self.etape(r.prochain, actif, numero)
        if r.resultat == "envoye":
            ligne = self.lignes(
                "select hors_ligne_a from numeros_whatsapp where id = %s", numero or self.numero
            )[0]
            if ligne["hors_ligne_a"] is not None and r.prochain == ligne["hors_ligne_a"]:
                self.etape(ligne["hors_ligne_a"], actif, numero)
        return r

    def heure_prevue(self, message_id: str) -> datetime:
        return self.lignes(
            "select envoyer_apres from file_envoi where message_id = %s", message_id
        )[0]["envoyer_apres"]

    def restrictions(self) -> list[tuple[str, str]]:
        return [
            (r["type"], r["motif"])
            for r in self.lignes(
                "select type, motif from restrictions_numero where type <> 'pause' order by debut"
            )
        ]


@pytest.fixture
def env(url_bd: str) -> Env:
    migrer(url_bd)
    return Env(url_bd)


TEXTE = "Bonjour Awa, ta commande de 15 000 F est bien reçue. Tu confirmes la livraison demain ?"


# --- Programmer -------------------------------------------------------------------------------


def test_programmer_range_le_message_une_seule_fois(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None and p.refus is None
    assert p.envoyer_apres is not None and p.envoyer_apres >= T0
    msg = env.lignes("select * from messages")[0]
    assert (msg["auteur"], msg["statut_envoi"], msg["contenu"]) == ("agent", "en_file", TEXTE)
    assert msg["cle_idempotence"] == f"envoi:premier_contact:{commande}:1"
    conv = env.lignes("select client_id, numero_id from conversations")
    assert conv == [{"client_id": client, "numero_id": env.numero}]
    # rejoué (même référence) : le même message, pas un second
    assert env.programmer(client, commande, TEXTE).message_id == p.message_id
    assert len(env.lignes("select id from file_envoi")) == 1


def test_nouveau_numero_rien_d_automatique_pendant_j0(env: Env) -> None:
    env.executer("update numeros_whatsapp set statut = 'deconnecte' where id = %s", env.numero)
    neuf, _ = env.ajouter_numero("+2250700000088", age_jours=0, palier=0)
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    assert p.envoyer_apres >= T0 + timedelta(days=1)  # J0 : aucun envoi automatique
    conv = env.lignes("select id, numero_id from conversations")
    assert [c["numero_id"] for c in conv] == [neuf]
    # le commerçant, lui, répond à la main dès J0
    humain = env.avec_cx(
        lambda cx: envoi.programmer(
            cx, boutique_id=env.boutique, client_id=client, conversation_id=conv[0]["id"],
            usage="humain", texte="Bonjour, c'est Awa.", reference="h", auteur="humain",
            maintenant=T0,
        )
    )  # fmt: skip
    assert humain.envoyer_apres is not None and humain.envoyer_apres < T0 + timedelta(hours=1)


def test_numero_supprime_ses_messages_ne_partent_pas_et_le_client_change_de_numero(
    env: Env,
) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None and p.envoyer_apres is not None
    conv = env.lignes("select id from conversations")[0]["id"]
    autre, _ = env.ajouter_numero("+2250700000088", age_jours=90, palier=7)
    env.executer(
        "update numeros_whatsapp set statut = 'supprime', supprime_le = now() where id = %s",
        env.numero,
    )
    # le message en file est abandonné, jamais envoyé
    assert env.envoyer(p.envoyer_apres).resultat == "refuse"
    assert env.waha.appels == []
    assert env.lignes("select statut_envoi from messages") == [{"statut_envoi": "echec"}]
    # un humain ne répond plus depuis la conversation du numéro supprimé…
    humain = env.avec_cx(
        lambda cx: envoi.programmer(
            cx, boutique_id=env.boutique, client_id=client, conversation_id=conv,
            usage="humain", texte="Bonjour Awa.", reference="h", auteur="humain", maintenant=T0,
        )
    )  # fmt: skip
    assert humain.refus == "numero_supprime"
    # … et sa prochaine commande passe par un autre numéro de la boutique
    with psycopg.connect(env.url, autocommit=True, row_factory=dict_row) as cx:
        commande2 = env.un(
            cx,
            "insert into commandes (boutique_id, shopify_id, produit_id, client_id, montant,"
            " recue_le, statut) values (%s, '2', %s, %s, 9000, %s, 'nouvelle') returning id",
            env.boutique, env.produit, client, T0 - timedelta(minutes=5),
        )  # fmt: skip
    texte2 = "Bonjour Awa, ta 2e commande est bien reçue. Tu confirmes ?"
    p2 = env.programmer(client, commande2, texte2, reference="2")
    assert p2.message_id is not None, p2.refus
    numeros = env.lignes(
        "select c.numero_id from messages m join conversations c on c.id = m.conversation_id"
        " where m.id = %s",
        p2.message_id,
    )
    assert numeros == [{"numero_id": autre}]


def test_vingt_messages_espaces_de_8_h_a_21_h_sans_texte_identique(env: Env) -> None:
    prevues = []
    for rang in range(20):
        client, commande = env.client(rang)
        texte = f"Bonjour, ta commande n°{1000 + rang} de 15 000 F est reçue. Tu confirmes ?"
        p = env.programmer(client, commande, texte, maintenant=T0.replace(hour=19), graine=rang)
        assert p.refus is None and p.envoyer_apres is not None
        prevues.append(p.envoyer_apres)
    prevues.sort()
    for avant, apres in zip(prevues, prevues[1:], strict=False):
        assert apres - avant >= timedelta(seconds=90)  # nouveaux inconnus : 45 s × 2 au moins
    for a in prevues:
        assert 8 <= a.astimezone(ABIDJAN).hour < 21
    textes = [m["contenu"] for m in env.lignes("select contenu from messages")]
    assert len(set(textes)) == 20
    # le même texte une seconde fois dans les 24 h : refusé (règle 29)
    client, commande = env.client(99)
    p = env.programmer(client, commande, textes[0], reference="x")
    assert (p.message_id, p.refus) == (None, "regle_29")


def test_garde_fou_j06_au_moment_d_envoyer(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    # un humain reprend la commande après la mise en file : plus rien d'automatique ne part
    env.executer("update commandes set reprise_en_main = true where id = %s", commande)
    assert env.envoyer(p.envoyer_apres).resultat == "refuse"
    assert env.waha.appels == []
    assert env.lignes("select statut_envoi from messages")[0]["statut_envoi"] == "echec"
    # et une nouvelle mise en file est refusée tout de suite
    autre = env.programmer(client, commande, "Bonjour, tu es là ?", reference="2")
    assert autre.refus == "garde_fou"


def test_refus_stop_liste_noire_et_commande_trop_ancienne(env: Env) -> None:
    client, commande = env.client(1)
    env.executer("update clients set stop = true where id = %s", client)
    assert env.programmer(client, commande, TEXTE).refus == "garde_fou"  # J06
    # règle 44 : un seul message d'excuse après le STOP
    excuse = "Pardon pour le dérangement, on ne t'écrira plus."
    assert env.programmer(client, commande, excuse, usage="excuse").refus is None
    deuxieme = env.programmer(client, commande, "Encore pardon.", usage="excuse", reference="2")
    assert deuxieme.refus == "regle_44"
    vieux, vieille = env.client(2, recue_il_y_a=timedelta(hours=80))
    assert env.programmer(vieux, vieille, TEXTE).refus == "regle_9"
    noir, sa_commande = env.client(3)
    env.executer(
        "insert into liste_noire (organisation_id, telephone) values (%s, '+2250701000003')",
        env.org,
    )
    assert env.programmer(noir, sa_commande, TEXTE).refus == "garde_fou"  # J06
    lien, la_commande = env.client(4)
    assert env.programmer(lien, la_commande, "Voir kola.ci/promo").refus is not None
    assert len(env.lignes("select id from messages")) == 1  # la seule excuse


# --- Envoyer ----------------------------------------------------------------------------------


def test_interrupteur_coupe_rien_ne_part(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    assert env.envoyer(p.envoyer_apres, actif=False).resultat == "inactif"
    assert env.waha.appels == []
    assert len(env.lignes("select id from file_envoi")) == 1


def test_envoi_avec_attitude_humaine(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None and p.message_id is not None
    trop_tot = env.envoyer(p.envoyer_apres - timedelta(seconds=30))
    assert trop_tot.resultat == "rien" and env.waha.appels == []
    r = env.envoyer(p.envoyer_apres)
    assert r.resultat == "envoye"
    assert env.waha.appels == ["en_ligne", "ecrit", "arret_ecrit", "envoi", "hors_ligne"]
    assert env.waha.envoyes == [("2250701000001@c.us", TEXTE)]
    msg = env.lignes("select statut_envoi, envoye_le, ref_externe from messages")[0]
    assert msg["statut_envoi"] == "envoye" and msg["ref_externe"] == "true_2250701000001@c.us_1"
    assert env.lignes("select id from file_envoi") == []
    # « en train d'écrire… » 80 à 130 ms par caractère (3 à 45 s), arrêt 0,3 à 1 s avant l'envoi,
    # hors ligne 10 à 60 s après
    parti = msg["envoye_le"]
    frappe_min = max(len(TEXTE) * 0.08, 3) + 0.3
    assert timedelta(seconds=frappe_min) <= parti - p.envoyer_apres <= timedelta(seconds=46)
    assert r.prochain is not None
    assert timedelta(seconds=10) <= r.prochain - parti <= timedelta(seconds=60)
    # par étapes : la tâche revient à l'heure de chaque geste, sans jamais attendre plus de 2 s
    # sur place (une réception ou un autre numéro ne reste pas bloqué derrière)
    assert len(env.etapes) >= 2 and env.etapes[0] == p.envoyer_apres
    assert env.attentes and all(a <= envoi.SUR_PLACE_S for a in env.attentes)
    # coches : livré puis lu ; un statut ne recule jamais
    for ack, attendu in ((2, "livre"), (3, "lu"), (2, "lu")):
        env.avec_cx(lambda cx, a=ack: envoi.noter_accuse(cx, env.numero, msg["ref_externe"], a))
        assert env.lignes("select statut_envoi from messages")[0]["statut_envoi"] == attendu


def test_par_etapes_un_seul_envoi_a_la_fois_et_stop_pendant_la_frappe(env: Env) -> None:
    premier, commande = env.client(1)
    autre, sa_commande = env.client(2)
    p = env.programmer(premier, commande, TEXTE)
    texte = "Bonjour, ta commande de 15 000 F est reçue. Tu confirmes ?"
    q = env.programmer(autre, sa_commande, texte)
    assert p.envoyer_apres is not None and q.envoyer_apres is not None
    # 1er passage : « en ligne, en train d'écrire… », puis la tâche rend sa place
    r = env.etape(p.envoyer_apres)
    assert r.resultat == "en_cours" and r.prochain is not None and r.prochain > p.envoyer_apres
    assert env.waha.appels == ["en_ligne", "ecrit"]
    # même dû, l'autre message ne commence pas tant que le premier n'est pas parti (règle 18)
    env.executer(
        "update file_envoi set envoyer_apres = %s where message_id = %s",
        p.envoyer_apres,
        q.message_id,
    )
    rien = env.etape(p.envoyer_apres + timedelta(seconds=1))
    assert rien.resultat == "rien" and env.waha.appels == ["en_ligne", "ecrit"]
    # le client dit STOP pendant la frappe : le message ne part pas
    env.executer("update clients set stop = true where id = %s", premier)
    fin = env.etape(r.prochain)
    assert fin.resultat == "refuse" and env.waha.envoyes == []
    statut = env.lignes("select statut_envoi from messages where id = %s", p.message_id)
    assert statut == [{"statut_envoi": "echec"}]


def test_coupure_reseau_pendant_l_envoi_aucun_doublon(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    env.waha.erreur = EchecWaha("WAHA sans réponse (ReadTimeout)", incertain=True)
    assert env.envoyer(p.envoyer_apres).resultat == "incertain"
    env.waha.erreur = None
    assert env.envoyer(p.envoyer_apres + timedelta(minutes=30)).resultat == "rien"
    assert env.waha.appels.count("envoi") == 1  # jamais renvoyé
    assert env.lignes("select statut_envoi from messages")[0]["statut_envoi"] == "echec"
    assert "whatsapp_envoi_incertain" in [a["type"] for a in env.lignes("select type from alertes")]


def test_worker_tombe_pendant_l_envoi_aucun_doublon(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    # le worker avait commencé l'envoi puis s'est arrêté : verrou expiré, ligne marquée
    env.executer(
        "update file_envoi set derniere_erreur = 'envoi_commence', verrou_jusqua = %s",
        p.envoyer_apres - timedelta(minutes=1),
    )
    assert env.envoyer(p.envoyer_apres).resultat == "incertain"
    assert env.waha.appels == []


def test_aucun_envoi_a_22_h_heure_du_client(env: Env) -> None:
    client, commande = env.client(1)
    a_22h = T0.replace(hour=22)
    p = env.programmer(client, commande, TEXTE, maintenant=a_22h)
    assert p.envoyer_apres is not None and p.message_id is not None
    assert p.envoyer_apres.astimezone(ABIDJAN).hour == 8  # le lendemain matin
    # même forcé « dû » à 22 h, le worker ne l'envoie pas : il le reporte
    env.executer("update file_envoi set envoyer_apres = %s", a_22h)
    assert env.envoyer(a_22h).resultat == "replanifie"
    assert env.waha.appels == []
    assert env.heure_prevue(p.message_id).astimezone(ABIDJAN).hour == 8


def test_reponses_d_un_humain_avant_8_h_partent_dans_l_ordre(env: Env) -> None:
    # 31 déc. : le client écrit à 6 h 31, un humain répond deux fois. La 2e réponse était prévue
    # à 8 h, la 1re attendant encore en file. Les deux partent sans attendre, dans l'ordre.
    client, commande = env.client(1)
    a_6h31 = T0.replace(hour=6, minute=31)
    env.executer(
        "insert into conversations (client_id, numero_id, commande_id) values (%s, %s, %s)",
        client, env.numero, commande,
    )  # fmt: skip
    env.executer(
        "insert into messages (conversation_id, auteur, type, contenu, cle_idempotence, cree_le)"
        " select id, 'client', 'texte', 'Hey', 'waha:x:m1', %s from conversations",
        a_6h31,
    )

    def humain(texte: str, reference: str, quand: datetime) -> envoi.Programme:
        return env.avec_cx(
            lambda cx: envoi.programmer(
                cx, boutique_id=env.boutique, client_id=client, commande_id=commande,
                usage="humain", texte=texte, reference=reference, auteur="humain",
                maintenant=quand, alea=random.Random(1),
            )
        )  # fmt: skip

    premiere = humain("Ça dit ?", "r1", a_6h31 + timedelta(seconds=37))
    deuxieme = humain("Okay", "r2", T0.replace(hour=6, minute=58))
    assert premiere.envoyer_apres is not None and deuxieme.envoyer_apres is not None
    assert premiere.envoyer_apres < T0.replace(hour=6, minute=33)
    assert premiere.envoyer_apres < deuxieme.envoyer_apres < T0.replace(hour=7)
    # Une heure après le message du client, ce serait une relance : on attend 8 h.
    tard = humain("Tu es là ?", "r3", T0.replace(hour=7, minute=40))
    assert tard.envoyer_apres == T0.replace(hour=8)


def test_erreur_401_arret_immediat_jusqu_a_intervention(env: Env) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    env.waha.erreur = EchecWaha("WAHA a répondu 401", code=401, corps="Unauthorized")
    assert env.envoyer(p.envoyer_apres).resultat == "arret"
    assert env.restrictions() == [("arret", "erreur_401")]
    fin = env.lignes("select fin from restrictions_numero where type = 'arret'")[0]["fin"]
    assert fin is None  # intervention manuelle
    env.waha.erreur = None
    plus_tard = p.envoyer_apres + timedelta(hours=2)
    assert env.envoyer(plus_tard).resultat == "bloque"
    assert env.waha.appels.count("envoi") == 1


@pytest.mark.parametrize("code", [463, 475])
def test_erreurs_463_475_plus_de_nouveaux_clients_sans_redemarrer(env: Env, code: int) -> None:
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.envoyer_apres is not None
    fin = T0 + timedelta(hours=8)
    env.waha.limites_lues = (
        Limites(verrou_actif=True, fin_verrou=fin) if code == 463
        else Limites(capping="CAPPED", fin_cycle=fin)
    )  # fmt: skip
    corps = f"server returned error {code}"
    env.waha.erreur = EchecWaha("WAHA a répondu 500", code=500, corps=corps)
    assert env.envoyer(p.envoyer_apres).resultat == "arret"
    assert env.restrictions() == [("sans_nouveaux", f"erreur_{code}")]
    assert env.lignes("select fin from restrictions_numero")[0]["fin"] == fin
    # aucun redémarrage ni reconnexion de la session : le faux WAHA n'en a même pas les méthodes
    assert "relancer" not in dir(env.waha) and "deconnecter" not in dir(env.waha)
    # un autre nouveau client attend la fin ; un client qui écrit reçoit sa réponse
    autre, sa_commande = env.client(2)
    texte = "Bonjour, ta commande est bien reçue. Tu confirmes ?"
    apres = env.etapes[-1] + timedelta(seconds=5)  # l'arrêt commence à l'heure de l'envoi
    nouvelle = env.programmer(autre, sa_commande, texte, maintenant=apres)
    assert nouvelle.refus == "aucun_numero"  # le seul numéro n'a plus le droit d'écrire au nouveau


def test_signaux_de_la_session_capping_et_failed(env: Env) -> None:
    def statut(etat: str, data: dict[str, Any] | None = None) -> None:
        evenement = {
            "event": "session.status",
            "session": env.session,
            "payload": {"status": etat, "data": data},
        }
        env.avec_cx(lambda cx: recevoir(cx, None, None, evenement))

    statut("WORKING", {"messageCapping": {"cappingStatus": "FIRST_WARNING", "cycleEnd": 0}})
    assert env.restrictions() == [("ralentir", "capping_avertissement")]
    fin = int((datetime.now(UTC) + timedelta(days=3)).timestamp())
    statut("WORKING", {"messageCapping": {"cappingStatus": "CAPPED", "cycleEnd": fin}})
    assert ("sans_nouveaux", "capping") in env.restrictions()
    statut("FAILED")
    assert ("arret", "session_failed") in env.restrictions()
    alertes = [a["type"] for a in env.lignes("select type from alertes")]
    assert {"whatsapp_ralentir", "whatsapp_sans_nouveaux", "whatsapp_arret"} <= set(alertes)


def test_premiere_connexion_lance_la_chauffe(env: Env) -> None:
    neuf, session = env.ajouter_numero("+2250700000077", age_jours=0, palier=0, statut="en_attente")
    env.executer("update numeros_whatsapp set chauffe_depuis = null where id = %s", neuf)
    evenement = {"event": "session.status", "session": session, "payload": {"status": "WORKING"}}
    env.avec_cx(lambda cx: recevoir(cx, None, None, evenement))
    ligne = env.lignes("select chauffe_depuis from numeros_whatsapp where id = %s", neuf)[0]
    assert ligne["chauffe_depuis"] is not None


# --- Surveillance -----------------------------------------------------------------------------


def _stops(env: Env, combien: int, quand: datetime) -> None:
    """Des clients qui ont dit STOP sur ce numéro (règle 49 : clients.stop_le, J10)."""
    for rang in range(combien):
        client, _ = env.client(500 + rang)
        env.executer("update clients set stop = true, stop_le = %s where id = %s", quand, client)
        env.executer(
            "insert into conversations (client_id, numero_id) values (%s, %s)", client, env.numero
        )


def test_surveillance_arreter_repos_reprise_et_bascule(env: Env) -> None:
    autre, _ = env.ajouter_numero("+2250700000066", age_jours=90, palier=7)
    client, commande = env.client(1)
    p = env.programmer(client, commande, TEXTE)
    assert p.message_id is not None
    conv = env.lignes("select numero_id from conversations")[0]["numero_id"]
    numeros = {env.numero, autre}
    # 3 clients ont dit stop sur le numéro qui porte ce premier contact (règle 49 : arrêter)
    env.numero = conv
    _stops(env, 3, T0 - timedelta(hours=1))
    bilan = env.avec_cx(lambda cx: envoi.surveiller(cx, T0, random.Random(1)))
    assert bilan["sanctions"] == 2 and bilan["bascules"] == 1
    assert env.restrictions() == [("repos", "regle_49"), ("reprise", "regle_49")]
    # le premier contact en attente est passé sur l'autre numéro (règle 53)
    apres = env.lignes("select numero_id from conversations where client_id = %s", client)
    assert len(apres) == 1
    assert apres[0]["numero_id"] == (numeros - {conv}).pop()


def test_surveillance_deux_arrets_en_7_jours_retrait_et_chauffe_depuis_le_debut(env: Env) -> None:
    env.executer(
        "insert into restrictions_numero (numero_id, type, motif, debut, fin)"
        " values (%s, 'repos', 'regle_49', %s, %s)",
        env.numero,
        T0 - timedelta(days=4),
        T0 - timedelta(days=2),
    )
    _stops(env, 3, T0 - timedelta(hours=1))
    env.avec_cx(lambda cx: envoi.surveiller(cx, T0, random.Random(1)))
    assert env.restrictions()[-1] == ("retrait", "regle_49")
    n = env.lignes("select chauffe_depuis, palier from numeros_whatsapp where id = %s", env.numero)
    assert n[0]["palier"] == 0 and n[0]["chauffe_depuis"] == T0 + timedelta(days=7)


def test_surveillance_prevoit_les_pauses_hors_ligne_une_fois_par_jour(env: Env) -> None:
    for _ in range(2):
        env.avec_cx(lambda cx: envoi.surveiller(cx, T0, random.Random(2)))
    pauses = env.lignes(
        "select debut, fin from restrictions_numero where numero_id = %s and type = 'pause'",
        env.numero,
    )
    assert 1 <= len(pauses) <= 2
