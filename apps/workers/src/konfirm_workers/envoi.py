"""J09 : envoi WhatsApp protégé — file d'envoi, cadence, attitude humaine, surveillance.

Tout envoi passe par ici :
1. `programmer` range le message (clé d'idempotence : jamais deux fois le même) et prévoit son
   heure dans file_envoi, en appliquant les règles anti-blocage (anti_blocage.prochain_creneau) ;
   un nouveau client reçoit un numéro choisi (règles 4 et 10), qu'il garde ensuite.
2. `envoyer_suivant` envoie le message dû d'un numéro (un seul à la fois, règle 18) : revérifie
   les règles, joue « vu, en ligne, en train d'écrire… » (21-26), envoie, puis note l'heure.
   Les gestes ont des heures fixes, gardées dans file_envoi.gestes : chaque passage joue ceux qui
   sont dus, puis rend sa place jusqu'au suivant (jamais plus de 2 s d'attente sur place).
   Avant l'appel à WAHA, la ligne est marquée « envoi_commence » : si le worker tombe pendant
   l'envoi, le message est déclaré incertain et n'est jamais renvoyé (pas de doublon).
3. `surveiller` calcule les indicateurs de chaque numéro (46-50), écrit les arrêts (52-55),
   fait monter ou descendre le palier (5, 20) et prévoit les pauses hors ligne (15).
4. `appliquer_limites` et les erreurs d'envoi branchent les signaux de WhatsApp : 401, 403 ou
   limite de débit (arrêt), 463 et 475 (plus de nouveaux clients, sans redémarrer la session),
   messageCapping (ralentir).

Garde-fou (J06) : `peut_ecrire_automatiquement` est vérifié au moment de programmer ET au moment
d'envoyer : liste noire, numéro invalide, STOP, commande reprise en main par un humain. Une
conversation reprise en main (J08) ne reçoit plus rien d'automatique non plus.

Interrupteur : sans ENVOI_WHATSAPP_ACTIF=true, rien ne part (les heures prévues restent lisibles
dans file_envoi). Jamais de téléphone complet ni de texte de message dans les journaux.
"""

import logging
import random
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import Any, Protocol
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import psycopg
from konfirm_api import alertes
from konfirm_api.etat_numeros import etat_numero
from konfirm_db.commandes import changer_statut
from konfirm_integrations.telephone import masquer, pour_whatsapp
from konfirm_integrations.whatsapp import Limites
from konfirm_integrations.whatsapp import reglages as R
from konfirm_integrations.whatsapp.anti_blocage import (
    Alea,
    AleaMin,
    Candidat,
    Demande,
    Indicateurs,
    MessageConv,
    Sanction,
    choisir_numero,
    est_affilee,
    evaluer,
    garde_suivi,
    gestes,
    indicateurs_normaux,
    palier_suivant,
    pauses_hors_ligne,
    prochain_creneau,
    sanctions,
    verifier_texte,
)
from konfirm_integrations.whatsapp.waha import EchecWaha
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb

journal = logging.getLogger("konfirm.envoi")

Connexion = psycopg.AsyncConnection[DictRow]
Dormir = Callable[[float], Awaitable[None]]

FUSEAU_PAR_DEFAUT = "Africa/Abidjan"
ENVOI_COMMENCE = "envoi_commence"
# Une étape dure quelques secondes : au-delà de 2 min, le worker qui la tenait est tombé.
VERROU = timedelta(minutes=2)
ESSAIS_MAX = 5


class Expediteur(Protocol):
    async def envoyer(self, session: str, destinataire: str, texte: str) -> str: ...
    async def vu(self, session: str, destinataire: str) -> None: ...
    async def ecrire(self, session: str, destinataire: str, en_cours: bool) -> None: ...
    async def presence(self, session: str, en_ligne: bool) -> None: ...
    async def limites(self, session: str) -> Limites | None: ...


def cle_envoi(usage: str, commande_id: str | None, reference: str) -> str:
    """Clé d'idempotence d'un message à envoyer : envoi:<usage>:<commande>:<référence>."""
    return f"envoi:{usage}:{commande_id or '-'}:{reference}"


def lire_cle(cle: str | None) -> tuple[str | None, str | None]:
    """(usage, commande) d'un message que nous avons envoyé, d'après sa clé."""
    if not cle or not cle.startswith("envoi:"):
        return None, None
    morceaux = cle.split(":", 3)
    if len(morceaux) < 4:
        return None, None
    return morceaux[1], (None if morceaux[2] == "-" else morceaux[2])


def _fuseau(nom: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(nom or FUSEAU_PAR_DEFAUT)
    except ZoneInfoNotFoundError:
        return ZoneInfo(FUSEAU_PAR_DEFAUT)


# --- Garde-fou avant tout message automatique (J06) --------------------------------------------


async def peut_ecrire_automatiquement(cx: Connexion, commande_id: Any) -> bool:
    """Non si : numéro en liste noire de l'organisation, numéro invalide, client qui a écrit
    STOP, ou commande reprise en main par un humain. Vérifié au moment de l'envoi, pas à la
    réception de la commande : un numéro mis en liste noire après coup n'est plus jamais contacté
    automatiquement."""
    ligne = await (
        await cx.execute(
            "select cl.telephone, cl.stop, c.reprise_en_main,"
            " exists (select 1 from liste_noire l where l.organisation_id = b.organisation_id"
            "         and l.telephone = cl.telephone) as en_liste_noire"
            " from commandes c join clients cl on cl.id = c.client_id"
            " join boutiques b on b.id = c.boutique_id where c.id = %s",
            (commande_id,),
        )
    ).fetchone()
    if ligne is None:
        return False
    return not (
        ligne["telephone"] is None
        or ligne["stop"]
        or ligne["reprise_en_main"]
        or ligne["en_liste_noire"]
    )


# --- Lecture de l'état --------------------------------------------------------------------------


async def _numero(cx: Connexion, numero_id: Any) -> dict[str, Any] | None:
    return await (
        await cx.execute(
            "select n.id, n.boutique_id, n.numero, n.statut, n.session_waha, n.chauffe_depuis,"
            " n.palier, n.palier_le, n.connecte_le, n.hors_ligne_a, n.delai_min_s, n.delai_max_s,"
            " n.montee_en_charge_jour, b.organisation_id, b.domaine_shopify"
            " from numeros_whatsapp n join boutiques b on b.id = n.boutique_id where n.id = %s",
            (numero_id,),
        )
    ).fetchone()


async def _historique(
    cx: Connexion, conversation_id: Any, sauf_message: Any = None
) -> list[MessageConv]:
    lignes = await (
        await cx.execute(
            "select auteur::text, coalesce(envoye_le, cree_le) as le, cle_idempotence"
            " from messages where conversation_id = %s and id is distinct from %s"
            " and (auteur = 'client' or envoye_le is not null"
            "      or exists (select 1 from file_envoi f where f.message_id = messages.id))"
            " order by le",
            (conversation_id, sauf_message),
        )
    ).fetchall()
    historique = []
    for ligne in lignes:
        usage, commande = lire_cle(ligne["cle_idempotence"])
        historique.append(MessageConv(ligne["auteur"], ligne["le"], usage, commande))
    return historique


async def _client(cx: Connexion, client_id: Any, organisation_id: Any) -> dict[str, Any]:
    """Le client, son fuseau (par l'indicatif de son téléphone) et s'il a dit stop (règle 44,
    sur tous les numéros du marchand : même téléphone dans une autre boutique compris)."""
    ligne = await (
        await cx.execute(
            "select c.id, c.boutique_id, c.telephone, c.wa_lid,"
            " (select m.fuseau from boutique_marches bm join marches m on m.id = bm.marche_id"
            "   where bm.boutique_id = c.boutique_id"
            "   order by (c.telephone like replace(m.indicatif, ' ', '') || '%%') desc, m.code"
            "   limit 1) as fuseau,"
            " exists (select 1 from clients a join boutiques b on b.id = a.boutique_id"
            "   where b.organisation_id = %s and a.stop"
            "   and (a.id = c.id or a.telephone = c.telephone)) as stop,"
            " exists (select 1 from liste_noire l where l.organisation_id = %s"
            "   and l.telephone = c.telephone) as liste_noire"
            " from clients c where c.id = %s",
            (organisation_id, organisation_id, client_id),
        )
    ).fetchone()
    if ligne is None:
        raise LookupError("client introuvable")
    return dict(ligne)


def _adresse(client: dict[str, Any]) -> str:
    """À qui écrire : le @lid si WhatsApp nous l'a donné, sinon le téléphone (…@c.us)."""
    if client["wa_lid"]:
        return str(client["wa_lid"])
    return f"{pour_whatsapp(str(client['telephone']))}@c.us"  # Bénin : l'ancien numéro


def _demande(
    historique: list[MessageConv],
    fuseau: ZoneInfo,
    maintenant: datetime,
    *,
    auteur: str = "agent",
    usage: str | None = None,
) -> Demande:
    client = [m.le for m in historique if m.auteur == "client"]
    nous = [m.le for m in historique if m.auteur != "client"]
    dernier_client = max(client) if client else None
    repond = dernier_client is not None and (not nous or dernier_client > max(nous))
    return Demande(
        fuseau=fuseau,
        # Le robot écrit à un inconnu (règle 7 : s'il a écrit en premier, il ne l'est pas). Les
        # quotas d'inconnus sont ceux du robot : le commerçant qui écrit lui-même n'y entre pas.
        nouvelle=not client and auteur != "humain",
        inconnu=not client,
        automatique=auteur != "humain",
        relance=usage == "relance",
        message_client_le=dernier_client if repond else None,
        client_ecrit_le=dernier_client,
        affilee=est_affilee(historique, maintenant),
    )


async def textes_24h(cx: Connexion, organisation_id: Any, maintenant: datetime) -> list[str]:
    """Nos textes des dernières 24 h, envoyés ou en file, tous clients confondus (règle 29)."""
    lignes = await (
        await cx.execute(
            "select m.contenu from messages m join conversations c on c.id = m.conversation_id"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " join boutiques b on b.id = n.boutique_id"
            " where b.organisation_id = %s and m.auteur in ('agent', 'systeme')"
            " and m.cree_le > %s and m.contenu is not null",
            (organisation_id, maintenant - R.TEXTE_IDENTIQUE_FENETRE),
        )
    ).fetchall()
    return [ligne["contenu"] for ligne in lignes]


async def alerter(
    cx: Connexion, n: dict[str, Any], action: str, details: dict[str, Any] | None = None
) -> None:
    """Une alerte dans la cloche (J10), sur ce numéro. Une seule ouverte à la fois par type."""
    if await alertes.lever(cx, n["organisation_id"], action, "numero_whatsapp", n["id"], details):
        journal.warning("alerte %s pour le numéro %s", action, masquer(n["numero"]))


# Une commande encore à confirmer : elle peut passer « À traiter » (règles 9, 40 et 41f).
STATUTS_A_CONFIRMER = ("nouvelle", "contactee", "discussion")


async def a_traiter(
    cx: Connexion, organisation_id: Any, commande_id: Any, conversation_id: Any, raison: str
) -> bool:
    """Règles 9, 40 et 41f : plus de WhatsApp automatique ; la commande passe « À traiter » et
    une personne appelle le client (alerte dans la cloche). Seulement avant la confirmation."""
    ligne = await (
        await cx.execute("select statut::text from commandes where id = %s", (commande_id,))
    ).fetchone()
    if ligne is None or ligne["statut"] not in STATUTS_A_CONFIRMER:
        return False
    motif = None if raison == "regle_9" else "pas_reponse"
    async with cx.transaction():
        await changer_statut(cx, [commande_id], "a_traiter", motif, "agent")
    await alertes.lever(
        cx, organisation_id, "humain_requis", "conversation" if conversation_id else "commande",
        conversation_id or commande_id, {"raison": raison},
    )  # fmt: skip
    return True


async def restreindre(
    cx: Connexion, n: dict[str, Any], s: Sanction, details: dict[str, Any] | None = None
) -> None:
    """Écrit un arrêt (sans doublon avec un arrêt du même type et du même motif en cours)."""
    deja = await (
        await cx.execute(
            "select 1 from restrictions_numero where numero_id = %s and type = %s and motif = %s"
            " and leve_le is null and debut <= %s and (fin is null or fin > %s)",
            (n["id"], s.type, s.motif, s.debut, s.debut),
        )
    ).fetchone()
    if deja is not None:
        return
    await cx.execute(
        "insert into restrictions_numero (numero_id, type, motif, debut, fin)"
        " values (%s, %s, %s, %s, %s)",
        (n["id"], s.type, s.motif, s.debut, s.fin),
    )
    if s.type not in ("pause", "reprise"):  # la reprise suit le repos : une seule alerte
        infos = {"motif": s.motif, "fin": s.fin, **(details or {})}
        await alerter(cx, n, f"whatsapp_{s.type}", infos)
    if s.remise_a_zero:  # règle 55 : chauffe depuis le début à la fin du retrait
        await cx.execute(
            "update numeros_whatsapp set chauffe_depuis = %s, palier = 0, palier_le = %s"
            " where id = %s",
            (s.fin, s.debut, n["id"]),
        )


async def _lever(cx: Connexion, n: dict[str, Any], motifs: tuple[str, ...], t: datetime) -> None:
    await cx.execute(
        "update restrictions_numero set leve_le = %s where numero_id = %s"
        " and motif = any(%s) and leve_le is null and (fin is null or fin > %s)",
        (t, n["id"], list(motifs), t),
    )


# --- Signaux de WhatsApp (fiche J09) ----------------------------------------------------------


async def appliquer_limites(
    cx: Connexion, n: dict[str, Any], limites: Limites, maintenant: datetime
) -> None:
    """messageCapping et reachoutTimelock. Jamais de redémarrage de la session pour 463 / 475."""
    if limites.verrou_actif:  # 463 : plus aucun nouveau client jusqu'à timeEnforcementEnds
        fin = limites.fin_verrou or maintenant + R.DUREE_BLOCAGE_PAR_DEFAUT
        if fin > maintenant:
            await restreindre(cx, n, Sanction("sans_nouveaux", "erreur_463", maintenant, fin))
    else:
        await _lever(cx, n, ("erreur_463",), maintenant)
    if limites.capping == R.CAPPING_BLOQUE:  # CAPPED : comme 475, jusqu'à cycleEnd
        fin = limites.fin_cycle or maintenant + R.DUREE_BLOCAGE_PAR_DEFAUT
        if fin > maintenant:
            await restreindre(cx, n, Sanction("sans_nouveaux", "capping", maintenant, fin))
    elif limites.capping in R.CAPPING_RALENTIR:
        fin = maintenant + R.DUREE_RALENTIR
        await restreindre(cx, n, Sanction("ralentir", "capping_avertissement", maintenant, fin))
    elif limites.capping is not None:
        await _lever(cx, n, ("capping", "erreur_475"), maintenant)


async def arreter_session_en_echec(cx: Connexion, n: dict[str, Any], maintenant: datetime) -> None:
    """Session FAILED : arrêt immédiat, jusqu'à une intervention (fiche J09)."""
    await restreindre(cx, n, Sanction("arret", "session_failed", maintenant, None))


async def noter_accuse(cx: Connexion, numero_id: Any, ident: str, ack: int) -> None:
    """Coches d'un message envoyé (règles 47 et 48). Un statut ne recule jamais."""
    statut = {-1: "echec", 2: "livre", 3: "lu", 4: "lu"}.get(ack)
    if statut is None:
        return
    await cx.execute(
        "update messages m set statut_envoi = %s from conversations c"
        " where c.id = m.conversation_id and c.numero_id = %s and m.ref_externe = %s"
        " and m.auteur <> 'client'"
        " and array_position(array['en_file','envoye','livre','lu'], m.statut_envoi)"
        "   < coalesce(array_position(array['en_file','envoye','livre','lu'], %s), 99)",
        (statut, numero_id, ident, statut),
    )


# --- 1. Programmer un message ------------------------------------------------------------------


@dataclass(frozen=True)
class Programme:
    message_id: str | None
    envoyer_apres: datetime | None
    refus: str | None = None  # règle qui interdit ce message, ou « aucun_numero »


async def programmer(
    cx: Connexion,
    *,
    boutique_id: Any,
    client_id: Any,
    usage: str,
    texte: str,
    reference: str,
    commande_id: Any = None,
    conversation_id: Any = None,
    auteur: str = "agent",
    maintenant: datetime,
    alea: Alea | None = None,
) -> Programme:
    """Range un message à envoyer et prévoit son heure. Rien n'est envoyé ici.

    `reference` rend l'appel idempotent : le même (usage, commande, référence) ne crée jamais
    un second message.
    """
    alea = alea or random.SystemRandom()
    cle = cle_envoi(usage, str(commande_id) if commande_id else None, reference)
    deja = await (
        await cx.execute(
            "select m.id, f.envoyer_apres from messages m"
            " left join file_envoi f on f.message_id = m.id where m.cle_idempotence = %s",
            (cle,),
        )
    ).fetchone()
    if deja is not None:
        return Programme(str(deja["id"]), deja["envoyer_apres"])

    # Seule exception au garde-fou : le message d'excuse après un STOP (règle 44, une seule fois).
    humain = auteur == "humain"
    if (
        not humain
        and usage != "excuse"
        and commande_id is not None
        and not await peut_ecrire_automatiquement(cx, commande_id)
    ):
        return Programme(None, None, "garde_fou")
    numeros = await (
        await cx.execute(
            "select id from numeros_whatsapp where boutique_id = %s and statut <> 'supprime'"
            " order by id",
            (boutique_id,),
        )
    ).fetchall()
    # La conversation donnée (réponse d'un humain), sinon la plus récente du client (règle 10) sur
    # un numéro qui existe encore : après une suppression, le client passe sur un autre numéro.
    existante = await (
        await cx.execute(
            "select c.id, c.numero_id, c.reprise_en_main, n.statut from conversations c"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " where c.client_id = %s and n.boutique_id = %s and (%s::uuid is null or c.id = %s)"
            " and (%s::uuid is not null or n.statut <> 'supprime')"
            " order by c.dernier_message_le desc nulls last limit 1",
            (client_id, boutique_id, conversation_id, conversation_id, conversation_id),
        )
    ).fetchone()
    if existante and existante["statut"] == "supprime":
        return Programme(None, None, "numero_supprime")
    if existante and existante["reprise_en_main"] and not humain and usage != "excuse":
        return Programme(None, None, "reprise_en_main")  # un humain a repris : l'agent se tait
    candidats = []
    for ligne in numeros:
        n = await _numero(cx, ligne["id"])
        if n is not None:
            etat = await etat_numero(cx, n, maintenant)
            candidats.append(Candidat(str(n["id"]), etat, n["statut"] == "connecte"))
    deja_numero = str(existante["numero_id"]) if existante else None
    choisi = choisir_numero(candidats, deja_numero, maintenant)  # règles 4 et 10
    if choisi is None:
        return Programme(None, None, "aucun_numero")

    async with cx.transaction():
        # Un seul programme à la fois par numéro : deux messages ne prennent pas le même créneau.
        await cx.execute("select 1 from numeros_whatsapp where id = %s for update", (choisi,))
        n = await _numero(cx, choisi)
        if n is None:
            return Programme(None, None, "aucun_numero")
        client = await _client(cx, client_id, n["organisation_id"])
        if client["liste_noire"]:
            return Programme(None, None, "liste_noire")
        commande = None
        if commande_id is not None:
            commande = await (
                await cx.execute(
                    "select recue_le from commandes where id = %s and client_id = %s",
                    (commande_id, client_id),
                )
            ).fetchone()
        conversation_id = existante["id"] if existante else None
        historique = await _historique(cx, conversation_id) if conversation_id else []
        # Un humain n'a pas les limites du robot (37-39, 43) ; le STOP vaut pour tous (44).
        refus = (
            ("regle_44" if client["stop"] else None)
            if humain
            else garde_suivi(
                historique,
                usage,
                str(commande_id) if commande_id else None,
                commande["recue_le"] if commande else None,
                client["stop"],
                maintenant,
            )
        )
        problemes = verifier_texte(
            texte,
            client_a_repondu=any(m.auteur == "client" for m in historique),
            domaines_boutique=[n["domaine_shopify"]],
            # règle 29 : pour les messages automatiques (un humain peut écrire « Merci »)
            envoyes_24h=[] if humain else await textes_24h(cx, n["organisation_id"], maintenant),
            humain=humain,
        )
        if refus == "regle_9" and commande_id is not None:
            await a_traiter(cx, n["organisation_id"], commande_id, conversation_id, "regle_9")
        if refus or problemes:
            return Programme(None, None, refus or problemes[0])
        etat = await etat_numero(cx, n, maintenant)
        demande = _demande(
            historique, _fuseau(client["fuseau"]), maintenant, auteur=auteur, usage=usage
        )
        # Jamais avant un message de la même conversation encore en file : l'ordre est gardé.
        # Un humain n'attend que les autres messages humains : un message du robot bloqué par
        # une règle (J0, quota…) ne retient pas sa réponse.
        avant = (
            await (
                await cx.execute(
                    "select max(f.envoyer_apres) as a from file_envoi f"
                    " join messages m on m.id = f.message_id where m.conversation_id = %s"
                    " and (not %s or m.auteur = 'humain')",
                    (conversation_id, humain),
                )
            ).fetchone()
            if conversation_id
            else None
        )
        if avant is not None and avant["a"] is not None:
            demande = replace(demande, au_plus_tot=avant["a"] + timedelta(seconds=1))
        creneau = prochain_creneau(etat, demande, maintenant, alea)
        if conversation_id is None:
            creee = await (
                await cx.execute(
                    "insert into conversations (client_id, numero_id, commande_id)"
                    " values (%s, %s, %s) returning id",
                    (client_id, choisi, commande_id),
                )
            ).fetchone()
            if creee is None:  # impossible : insert … returning
                raise LookupError("conversation non créée")
            conversation_id = creee["id"]
        message = await (
            await cx.execute(
                "insert into messages (conversation_id, auteur, type, contenu, statut_envoi,"
                " cle_idempotence, cree_le) values (%s, %s, 'texte', %s, 'en_file', %s, %s)"
                " on conflict (cle_idempotence) do nothing returning id",
                (conversation_id, auteur, texte.strip(), cle, maintenant),
            )
        ).fetchone()
        if message is None:  # programmé à l'instant par un autre appel
            return Programme(None, None, "doublon")
        # Bloqué jusqu'à une intervention : en file quand même, revérifié toutes les heures.
        a = creneau.a or maintenant + timedelta(hours=1)
        await cx.execute(
            "insert into file_envoi (message_id, envoyer_apres, derniere_erreur)"
            " values (%s, %s, %s)",
            (message["id"], a, None if creneau.a else creneau.motif),
        )
    return Programme(str(message["id"]), a)


# --- 2. Envoyer le message dû d'un numéro ------------------------------------------------------


@dataclass(frozen=True)
class Resultat:
    # envoye, en_cours, rien, inactif, replanifie, bloque, refuse, incertain, arret, erreur
    resultat: str
    prochain: datetime | None = None  # heure de la prochaine étape de ce numéro
    message_id: Any = None  # le message envoyé (pour prévoir son rappel ou sa relance)


# Un geste dû dans moins de 2 s est attendu sur place ; au-delà, la tâche rend sa place et revient
# à l'heure du geste (« en train d'écrire… » 2 à 12 s, « hors ligne » 10 à 60 s après l'envoi).
SUR_PLACE_S = 2.0
# Un message est dû s'il l'est dans les 2 s : la file est relevée chaque seconde.
TOLERANCE = timedelta(seconds=2)


async def _prochain(cx: Connexion, numero_id: Any) -> datetime | None:
    """L'heure de la prochaine étape du numéro : un message, un geste, ou « hors ligne »."""
    ligne = await (
        await cx.execute(
            "select least((select min(f.envoyer_apres) from file_envoi f"
            "   join messages m on m.id = f.message_id"
            "   join conversations c on c.id = m.conversation_id where c.numero_id = %s),"
            " (select hors_ligne_a from numeros_whatsapp where id = %s)) as a",
            (numero_id, numero_id),
        )
    ).fetchone()
    return ligne["a"] if ligne else None


async def _abandonner(cx: Connexion, f: dict[str, Any], statut: str, motif: str) -> None:
    async with cx.transaction():
        await cx.execute(
            "update messages set statut_envoi = %s where id = %s", (statut, f["message_id"])
        )
        await cx.execute("delete from file_envoi where id = %s", (f["id"],))
    journal.info("message %s abandonné : %s", f["message_id"], motif)


async def _reporter(cx: Connexion, f: dict[str, Any], a: datetime, motif: str | None) -> None:
    """Plus tard, et depuis le début : les gestes déjà joués seront rejoués."""
    await cx.execute(
        "update file_envoi set envoyer_apres = %s, verrou_jusqua = null, derniere_erreur = %s,"
        " gestes = null where id = %s",
        (a, motif, f["id"]),
    )


async def _prendre(cx: Connexion, numero_id: Any, maintenant: datetime) -> dict[str, Any] | None:
    """La ligne à traiter : l'envoi déjà commencé de ce numéro s'il en a un (un seul à la fois,
    règle 18), sinon le message dû le plus ancien. None : rien à faire maintenant."""
    async with cx.transaction():
        choix = (
            " from file_envoi f join messages m on m.id = f.message_id"
            " join conversations c on c.id = m.conversation_id where c.numero_id = %s"
        )
        en_cours = await (
            await cx.execute(
                "select f.id, f.message_id, f.essais, f.derniere_erreur, f.gestes,"
                " f.envoyer_apres, f.verrou_jusqua" + choix + " and f.gestes is not null"
                " limit 1 for update of f skip locked",
                (numero_id,),
            )
        ).fetchone()
        f: dict[str, Any] | None
        if en_cours is not None:
            verrouille = en_cours["verrou_jusqua"] and en_cours["verrou_jusqua"] >= maintenant
            if verrouille or en_cours["envoyer_apres"] > maintenant + TOLERANCE:
                return None  # son geste suivant n'est pas encore dû : aucun autre ne commence
            f = en_cours
        else:
            f = await (
                await cx.execute(
                    "select f.id, f.message_id, f.essais, f.derniere_erreur, f.gestes"
                    + choix
                    + " and f.envoyer_apres <= %s"
                    " and (f.verrou_jusqua is null or f.verrou_jusqua < %s)"
                    " order by f.envoyer_apres limit 1 for update of f skip locked",
                    (numero_id, maintenant + TOLERANCE, maintenant),
                )
            ).fetchone()
            if f is None:
                return None
        await cx.execute(
            "update file_envoi set verrou_jusqua = %s,"
            " essais = essais + case when gestes is null then 1 else 0 end where id = %s",
            (maintenant + VERROU, f["id"]),
        )
    return dict(f)


async def _hors_ligne(
    cx: Connexion, waha: Expediteur, n: dict[str, Any], maintenant: datetime
) -> None:
    """Règle 26 : hors ligne 10 à 60 s après un envoi, si aucun autre n'a commencé depuis."""
    if n["hors_ligne_a"] is None or n["hors_ligne_a"] > maintenant + TOLERANCE:
        return
    await cx.execute("update numeros_whatsapp set hors_ligne_a = null where id = %s", (n["id"],))
    try:
        await waha.presence(str(n["session_waha"]), False)
    except EchecWaha as e:
        journal.info("présence hors ligne non jouée : %s", e)


@dataclass(frozen=True)
class _Envoi:
    """Ce qu'il faut pour jouer les gestes d'un message et l'envoyer."""

    f: dict[str, Any]
    n: dict[str, Any]
    message_id: Any
    conversation_id: Any
    texte: str
    session: str
    adresse: str
    humain: bool
    usage: str | None


def _plan(suite: list[Any], maintenant: datetime) -> list[dict[str, str]]:
    """Les gestes à des heures fixes : tirées une fois, elles ne bougent plus d'une étape à
    l'autre."""
    plan, a = [], maintenant
    for geste in suite:
        a += timedelta(seconds=geste.attendre_s)
        plan.append({"action": geste.action, "a": a.isoformat()})
    return plan


async def _encore_permis(cx: Connexion, e: _Envoi) -> str | None:
    """Juste avant l'envoi : le message n'a pas été retiré (STOP…), le client n'a pas dit STOP,
    aucun humain n'a repris la conversation depuis le premier geste."""
    ligne = await (
        await cx.execute(
            "select cl.stop, c.reprise_en_main,"
            " exists (select 1 from file_envoi where id = %s) as en_file"
            " from conversations c join clients cl on cl.id = c.client_id where c.id = %s",
            (e.f["id"], e.conversation_id),
        )
    ).fetchone()
    if ligne is None or not ligne["en_file"]:
        return "retire"
    if ligne["stop"] and e.usage != "excuse":
        return "regle_44"
    if ligne["reprise_en_main"] and not e.humain and e.usage != "excuse":
        return "reprise_en_main"
    return None


async def _derouler(
    cx: Connexion,
    waha: Expediteur,
    e: _Envoi,
    plan: list[dict[str, str]],
    maintenant: datetime,
    attendre: Dormir,
) -> Resultat:
    """Joue les gestes dus (attente sur place de 2 s au plus), puis rend la place jusqu'au geste
    suivant. Au geste « envoi », le message part ; « hors ligne » est noté sur le numéro."""
    instant = maintenant
    while plan:
        a = datetime.fromisoformat(plan[0]["a"])
        action = plan[0]["action"]
        attente = (a - instant).total_seconds()
        if action == "hors_ligne":
            break
        if attente > SUR_PLACE_S:
            await cx.execute(
                "update file_envoi set gestes = %s, envoyer_apres = %s, verrou_jusqua = null"
                " where id = %s",
                (Jsonb(plan), a, e.f["id"]),
            )
            return Resultat("en_cours", await _prochain(cx, e.n["id"]))
        await attendre(attente)
        instant = max(instant, a)
        plan = plan[1:]
        if action == "envoi":
            return await _envoyer(cx, waha, e, plan, instant)
        try:
            match action:
                case "vu":
                    await waha.vu(e.session, e.adresse)
                case "en_ligne":
                    await waha.presence(e.session, True)
                case "ecrit":
                    await waha.ecrire(e.session, e.adresse, True)
                case "pause_ecrit" | "arret_ecrit":
                    await waha.ecrire(e.session, e.adresse, False)
        except EchecWaha as erreur:  # un geste manqué n'empêche pas l'envoi
            journal.info("geste %s non joué : %s", action, erreur)
    # Plus de geste avant l'envoi (impossible : le plan finit par l'envoi) : on recommence.
    await _reporter(cx, e.f, instant, None)
    return Resultat("replanifie", await _prochain(cx, e.n["id"]))


async def _envoyer(
    cx: Connexion, waha: Expediteur, e: _Envoi, reste: list[dict[str, str]], instant: datetime
) -> Resultat:
    refus = await _encore_permis(cx, e)
    if refus == "retire":
        return Resultat("refuse", await _prochain(cx, e.n["id"]))
    if refus is not None:
        await _abandonner(cx, e.f, "echec", refus)
        return Resultat("refuse", await _prochain(cx, e.n["id"]))
    await cx.execute(
        "update file_envoi set derniere_erreur = %s where id = %s", (ENVOI_COMMENCE, e.f["id"])
    )
    try:
        ident = await waha.envoyer(e.session, e.adresse, e.texte)
    except EchecWaha as erreur:
        return await _echec_d_envoi(cx, waha, e.n, e.f, erreur, instant)
    hors_ligne = next((datetime.fromisoformat(g["a"]) for g in reste), None)
    async with cx.transaction():
        await cx.execute(
            "update messages set statut_envoi = 'envoye', envoye_le = %s, ref_externe = %s"
            " where id = %s",
            (instant, ident or None, e.message_id),
        )
        await cx.execute(
            "update conversations set dernier_message_le = %s where id = %s",
            (instant, e.conversation_id),
        )
        await cx.execute("delete from file_envoi where id = %s", (e.f["id"],))
        # Hors ligne 10 à 60 s après, sauf si un autre envoi commence avant (26).
        await cx.execute(
            "update numeros_whatsapp set hors_ligne_a = %s where id = %s", (hors_ligne, e.n["id"])
        )
    return Resultat("envoye", await _prochain(cx, e.n["id"]), e.message_id)


async def envoyer_suivant(
    cx: Connexion,
    waha: Expediteur,
    numero_id: Any,
    maintenant: datetime,
    *,
    actif: bool,
    alea: Alea | None = None,
    dormir: Dormir | None = None,
) -> Resultat:
    """Joue l'étape due de ce numéro : commence l'envoi du message dû (si toutes les règles le
    permettent), ou continue celui déjà commencé. Ne garde jamais sa place plus de quelques
    secondes : « en_cours » dit à quelle heure revenir."""
    if not actif:
        return Resultat("inactif", await _prochain(cx, numero_id))
    alea = alea or random.SystemRandom()

    async def attendre(secondes: float) -> None:
        if dormir is not None and secondes > 0:
            await dormir(secondes)

    f = await _prendre(cx, numero_id, maintenant)
    n = await _numero(cx, numero_id)
    if n is None:
        return Resultat("rien")
    if f is None:
        await _hors_ligne(cx, waha, n, maintenant)
        return Resultat("rien", await _prochain(cx, numero_id))
    if f["derniere_erreur"] == ENVOI_COMMENCE:
        # Le worker est tombé pendant l'envoi : peut-être parti. On ne renvoie jamais.
        await _abandonner(cx, f, "echec", "envoi interrompu")
        await alerter(cx, n, "whatsapp_envoi_incertain", {"message_id": f["message_id"]})
        return Resultat("incertain", await _prochain(cx, numero_id))
    if n["statut"] == "supprime":  # ses messages encore en file ne partiront jamais
        await _abandonner(cx, f, "echec", "numero_supprime")
        return Resultat("refuse", await _prochain(cx, numero_id))
    if n["statut"] != "connecte":
        await _reporter(cx, f, maintenant + timedelta(minutes=10), f"numero_{n['statut']}")
        return Resultat("bloque", await _prochain(cx, numero_id))

    message = await (
        await cx.execute(
            "select m.id, m.contenu, m.cle_idempotence, m.auteur::text, c.id as conversation_id,"
            " c.client_id, c.commande_id, c.reprise_en_main from messages m"
            " join conversations c on c.id = m.conversation_id where m.id = %s",
            (f["message_id"],),
        )
    ).fetchone()
    if message is None:
        return Resultat("rien")
    client = await _client(cx, message["client_id"], n["organisation_id"])
    usage, commande = lire_cle(message["cle_idempotence"])
    humain = message["auteur"] == "humain"
    texte = str(message["contenu"] or "")
    e = _Envoi(
        f=f,
        n=n,
        message_id=message["id"],
        conversation_id=message["conversation_id"],
        texte=texte,
        session=str(n["session_waha"]),
        adresse=_adresse(client),
        humain=humain,
        usage=usage,
    )
    if f["gestes"] is not None:  # envoi déjà commencé : on reprend au geste dû
        return await _derouler(cx, waha, e, list(f["gestes"]), maintenant, attendre)

    historique = await _historique(cx, message["conversation_id"], sauf_message=message["id"])
    demande = _demande(
        historique,
        _fuseau(client["fuseau"]),
        maintenant,
        auteur=message["auteur"],
        usage=usage,
    )
    etat = await etat_numero(cx, n, maintenant, sauf_message=message["id"])
    # Au moment d'envoyer, seuls comptent les envois faits ou dus : un message prévu plus tard
    # se recalera lui-même à son heure (sinon deux messages en file se repoussent sans fin).
    etat = replace(etat, envois=[x for x in etat.envois if x.le <= maintenant + TOLERANCE])

    # Toujours permis maintenant ? (bas des fourchettes : pas de nouveau tirage)
    creneau = prochain_creneau(etat, demande, maintenant, AleaMin())
    if creneau.a is None:
        await _reporter(cx, f, maintenant + timedelta(hours=1), creneau.motif)
        return Resultat("bloque", await _prochain(cx, numero_id))
    if creneau.a > maintenant + TOLERANCE:
        nouveau = prochain_creneau(etat, demande, maintenant, alea)
        await _reporter(cx, f, nouveau.a or creneau.a, nouveau.motif)
        return Resultat("replanifie", await _prochain(cx, numero_id))
    commande_id = commande or message["commande_id"]
    if humain:  # un humain n'a pas les limites du robot ; le STOP vaut pour tous (44)
        refus = "regle_44" if client["stop"] else None
    else:
        recue = (
            await (
                await cx.execute("select recue_le from commandes where id = %s", (commande_id,))
            ).fetchone()
            if commande_id
            else None
        )
        refus = garde_suivi(
            historique,
            usage or "",
            str(commande_id) if commande_id else None,
            recue["recue_le"] if recue else None,
            client["stop"],
            maintenant,
        )
    problemes = verifier_texte(
        texte,
        client_a_repondu=any(m.auteur == "client" for m in historique),
        domaines_boutique=[n["domaine_shopify"]],
        envoyes_24h=[]
        if humain
        else [t for t in await textes_24h(cx, n["organisation_id"], maintenant) if t != texte],
        humain=humain,
    )
    if refus is None and message["reprise_en_main"] and not humain and usage != "excuse":
        refus = "reprise_en_main"  # un humain a repris la conversation : l'agent se tait
    if (
        refus is None
        and not humain
        and usage != "excuse"  # règle 44 : l'excuse après un STOP passe, une seule fois
        and commande_id
        and not await peut_ecrire_automatiquement(cx, commande_id)
    ):
        refus = "garde_fou"  # J06 : liste noire, STOP, numéro invalide, reprise en main
    if refus or problemes or client["liste_noire"]:
        await _abandonner(cx, f, "echec", refus or (problemes[0] if problemes else "liste_noire"))
        return Resultat("refuse", await _prochain(cx, numero_id))

    # Attitude humaine (21-26), puis l'envoi : un plan de gestes à heures fixes, joué par étapes.
    # De nouveau en ligne : le « hors ligne » prévu après l'envoi précédent n'a plus lieu (26).
    await cx.execute("update numeros_whatsapp set hors_ligne_a = null where id = %s", (n["id"],))
    plan = _plan(gestes(texte, demande.message_client_le, maintenant, alea), maintenant)
    return await _derouler(cx, waha, e, plan, maintenant, attendre)


async def _echec_d_envoi(
    cx: Connexion,
    waha: Expediteur,
    n: dict[str, Any],
    f: dict[str, Any],
    erreur: EchecWaha,
    maintenant: datetime,
) -> Resultat:
    motif = erreur.motif
    if motif == "incertain":  # peut-être parti : jamais renvoyé
        await _abandonner(cx, f, "echec", "envoi incertain")
        await alerter(cx, n, "whatsapp_envoi_incertain", {"message_id": f["message_id"]})
        return Resultat("incertain", await _prochain(cx, n["id"]))
    if motif in ("erreur_401", "erreur_403", "erreur_429"):  # règle 51 : arrêt immédiat
        await restreindre(cx, n, Sanction("arret", motif, maintenant, None))
        await _reporter(cx, f, maintenant + timedelta(hours=1), motif)
        return Resultat("arret", await _prochain(cx, n["id"]))
    if motif in ("erreur_463", "erreur_475"):
        # Plus de nouveaux clients jusqu'à la date donnée par WhatsApp ; on ne redémarre pas.
        limites = None
        try:
            limites = await waha.limites(str(n["session_waha"]))
        except EchecWaha as e:
            journal.info("limites non lues : %s", e)
        if motif == "erreur_463":
            fin = limites.fin_verrou if limites and limites.fin_verrou else None
        else:
            fin = limites.fin_cycle if limites and limites.fin_cycle else None
        fin = fin if fin and fin > maintenant else maintenant + R.DUREE_BLOCAGE_PAR_DEFAUT
        await restreindre(cx, n, Sanction("sans_nouveaux", motif, maintenant, fin))
        await _reporter(cx, f, fin, motif)
        return Resultat("arret", await _prochain(cx, n["id"]))
    if f["essais"] >= ESSAIS_MAX:
        await _abandonner(cx, f, "echec", motif)
        return Resultat("erreur", await _prochain(cx, n["id"]))
    attente = timedelta(minutes=2 ** f["essais"])
    await _reporter(cx, f, maintenant + attente, motif)
    return Resultat("erreur", await _prochain(cx, n["id"]))


# --- 3. Surveillance (toutes les 15 min) -------------------------------------------------------


async def indicateurs(cx: Connexion, numero_id: Any, maintenant: datetime) -> Indicateurs:
    """Les 24 dernières heures d'un numéro (règles 6 et 46 à 50)."""
    jour = maintenant - timedelta(hours=24)
    ligne = await (
        await cx.execute(
            "with nos as ("
            "  select m.*, not exists (select 1 from messages p"
            "    where p.conversation_id = m.conversation_id and p.cree_le < m.cree_le) as ouvre"
            "  from messages m join conversations c on c.id = m.conversation_id"
            "  where c.numero_id = %(n)s and m.auteur in ('agent', 'systeme')"
            "  and m.envoye_le > %(jour)s)"
            " select"
            "  count(*) filter (where ouvre and envoye_le < %(heure)s) as nouvelles,"
            "  count(*) filter (where ouvre and envoye_le < %(heure)s and exists ("
            "    select 1 from messages r where r.conversation_id = nos.conversation_id"
            "    and r.auteur = 'client' and r.cree_le > nos.envoye_le)) as nouvelles_repondues,"
            "  count(*) filter (where envoye_le < %(dix)s) as envoyes,"
            "  count(*) filter (where envoye_le < %(dix)s and statut_envoi in ('livre', 'lu'))"
            "   as livres,"
            "  count(*) filter (where statut_envoi = 'envoye' and envoye_le < %(six)s) as une_coche"
            " from nos",
            {
                "n": numero_id,
                "jour": jour,
                "heure": maintenant - timedelta(hours=1),
                "dix": maintenant - timedelta(minutes=10),
                "six": maintenant - R.UNE_COCHE_APRES,
            },
        )
    ).fetchone()
    autres = await (
        await cx.execute(
            "select"
            " (select count(*) from messages m join conversations c on c.id = m.conversation_id"
            "   where c.numero_id = %(n)s and m.auteur = 'client' and m.cree_le > %(jour)s)"
            "   as recus,"
            " (select count(*) from alertes where objet_id = %(n)s"
            "   and type = 'whatsapp_deconnecte' and cree_le > %(jour)s) as deconnexions,"
            " (select count(distinct cl.id) from clients cl"
            "   join conversations c on c.client_id = cl.id"
            "   where c.numero_id = %(n)s and cl.stop_le > %(jour)s) as stops",
            {"n": numero_id, "jour": jour},
        )
    ).fetchone()
    valeurs = {**(ligne or {}), **(autres or {})}
    return Indicateurs(**{k: int(v or 0) for k, v in valeurs.items()})


async def basculer(cx: Connexion, n: dict[str, Any], maintenant: datetime) -> int:
    """Règle 53 : les premiers contacts en attente sur ce numéro passent sur un autre numéro de
    la boutique. Un client déjà en conversation reste sur le sien (règle 10)."""
    en_attente = await (
        await cx.execute(
            "select m.id as message_id, c.id as conversation_id, c.client_id, c.commande_id"
            " from file_envoi f join messages m on m.id = f.message_id"
            " join conversations c on c.id = m.conversation_id"
            " where c.numero_id = %s and not exists (select 1 from messages p"
            "   where p.conversation_id = c.id and p.id <> m.id)",
            (n["id"],),
        )
    ).fetchall()
    if not en_attente:
        return 0
    autres = await (
        await cx.execute(
            "select id from numeros_whatsapp where boutique_id = %s and id <> %s",
            (n["boutique_id"], n["id"]),
        )
    ).fetchall()
    candidats = []
    for ligne in autres:
        autre = await _numero(cx, ligne["id"])
        if autre is not None:
            etat = await etat_numero(cx, autre, maintenant)
            candidats.append(Candidat(str(autre["id"]), etat, autre["statut"] == "connecte"))
    bascules = 0
    for attente in en_attente:
        choisi = choisir_numero(candidats, None, maintenant)
        if choisi is None:
            break
        async with cx.transaction():
            cible = await (
                await cx.execute(
                    "insert into conversations (client_id, numero_id, commande_id)"
                    " values (%s, %s, %s) on conflict (client_id, numero_id)"
                    " do update set commande_id = coalesce(excluded.commande_id,"
                    "  conversations.commande_id) returning id",
                    (attente["client_id"], choisi, attente["commande_id"]),
                )
            ).fetchone()
            if cible is None:
                continue
            await cx.execute(
                "update messages set conversation_id = %s where id = %s",
                (cible["id"], attente["message_id"]),
            )
            await cx.execute(
                "update file_envoi set envoyer_apres = %s, derniere_erreur = 'bascule'"
                " where message_id = %s",
                (maintenant, attente["message_id"]),
            )
            await cx.execute(
                "delete from conversations where id = %s and not exists"
                " (select 1 from messages where conversation_id = %s)",
                (attente["conversation_id"], attente["conversation_id"]),
            )
        bascules += 1
    if bascules:
        await alerter(cx, n, "whatsapp_bascule", {"messages": bascules})
    return bascules


async def surveiller(
    cx: Connexion, maintenant: datetime, alea: Alea | None = None
) -> dict[str, int]:
    """Contrôle de chaque numéro connecté : arrêts (46-55), palier (5, 20), pauses (15)."""
    alea = alea or random.SystemRandom()
    bilan = {"numeros": 0, "sanctions": 0, "paliers": 0, "bascules": 0}
    numeros = await (
        await cx.execute(
            "select id from numeros_whatsapp where statut in ('connecte', 'pause')"
            " and chauffe_depuis is not null"
        )
    ).fetchall()
    for ligne in numeros:
        n = await _numero(cx, ligne["id"])
        if n is None:
            continue
        bilan["numeros"] += 1
        ind = await indicateurs(cx, n["id"], maintenant)
        etat = await etat_numero(cx, n, maintenant)
        niveau, regles = evaluer(ind)
        motif = regles[0] if regles else "normal"
        ecrites = sanctions(niveau, motif, etat.restrictions, maintenant)
        for s in ecrites:
            await restreindre(cx, n, s, {"indicateurs": ind.__dict__})
            bilan["sanctions"] += 1
        if any(s.type in ("repos", "retrait") for s in ecrites):
            bilan["bascules"] += await basculer(cx, n, maintenant)
        derniere = await (
            await cx.execute(
                "select max(m.envoye_le) as le from messages m"
                " join conversations c on c.id = m.conversation_id where c.numero_id = %s",
                (n["id"],),
            )
        ).fetchone()
        nouveau = palier_suivant(
            n["palier"],
            n["palier_le"],
            n["chauffe_depuis"],
            derniere["le"] if derniere else None,
            indicateurs_normaux(ind) and not ecrites,
            maintenant,
            n["montee_en_charge_jour"],
        )
        if nouveau != n["palier"]:
            await cx.execute(
                "update numeros_whatsapp set palier = %s, palier_le = %s where id = %s",
                (nouveau, maintenant, n["id"]),
            )
            bilan["paliers"] += 1
        await _prevoir_pauses(cx, n, maintenant, alea)
    return bilan


async def _prevoir_pauses(
    cx: Connexion, n: dict[str, Any], maintenant: datetime, alea: Alea
) -> None:
    """1 à 2 pauses hors ligne par jour, prévues une fois par jour (règle 15)."""
    fuseau_ligne = await (
        await cx.execute(
            "select m.fuseau from boutique_marches bm join marches m on m.id = bm.marche_id"
            " where bm.boutique_id = %s order by m.code limit 1",
            (n["boutique_id"],),
        )
    ).fetchone()
    fuseau = _fuseau(fuseau_ligne["fuseau"] if fuseau_ligne else None)
    jour = maintenant.astimezone(fuseau).replace(hour=0, minute=0, second=0, microsecond=0)
    deja = await (
        await cx.execute(
            "select 1 from restrictions_numero where numero_id = %s and type = 'pause'"
            " and debut >= %s and debut < %s",
            (n["id"], jour, jour + timedelta(days=1)),
        )
    ).fetchone()
    if deja is None:
        for pause in pauses_hors_ligne(jour, alea):
            await restreindre(cx, n, pause)
