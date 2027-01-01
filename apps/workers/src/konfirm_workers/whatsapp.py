"""J08 : réception WhatsApp (WAHA) — d'un webhook signé à un message rangé, sans doublon.

- Message : dédoublonné par waha:<session>:<id du message> ; le fichier (vocal, photo) est
  téléchargé tout de suite, car WAHA ne le garde que 180 s ; puis le client est retrouvé :
  1. expéditeur @c.us : par son téléphone ;
  2. expéditeur @lid : par wa_lid ;
  3. sinon : WAHA traduit le @lid (champ pn), on cherche par téléphone et on retient wa_lid ;
  4. pn inconnu : aucun client créé, le message attend (nouvel essai plus tard) et une alerte
     est levée. Un @lid n'est jamais pris pour un numéro de téléphone.
  Le message rejoint la conversation du client sur ce numéro, rattachée à sa commande en cours.
- Changement d'état de session : WORKING = connecté (la chauffe démarre à la 1re connexion) ;
  FAILED ou STOPPED = déconnecté (alerte si le numéro était connecté ; FAILED = arrêt immédiat) ;
  PASSKEY_REQUIRED est compté dans le journal d'audit. Les limites de WhatsApp qui l'accompagnent
  (messageCapping, reachoutTimelock) deviennent des arrêts (J09, voir envoi.py).
- Coches (message.ack) : livré, lu (règles 47 et 48).

Les alertes vont dans la cloche (table alertes, J10) ; elles se règlent seules quand la
situation revient (numéro reconnecté…).
Jamais de téléphone complet ni de contenu de message dans les journaux.
"""

import logging
import mimetypes
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol
from uuid import UUID

import httpx
import psycopg
from konfirm_api import alertes
from konfirm_api.config import Config
from konfirm_integrations.stockage import EchecStockage, Stockage
from konfirm_integrations.transcription import EchecTranscription, Transcripteur, Transcription
from konfirm_integrations.whatsapp import (
    AccuseReception,
    ChangementStatut,
    MessageRecu,
    Refus,
    lire_evenement,
)
from konfirm_integrations.whatsapp.evenements import (
    EtatSession,
    est_discussion_privee,
    est_lid,
    telephone_de,
)
from konfirm_integrations.whatsapp.waha import EchecWaha, Fichier, Waha
from psycopg.rows import DictRow, dict_row

from konfirm_workers import envoi, suivi
from konfirm_workers.suivi import STATUTS_EN_COURS

journal = logging.getLogger("konfirm.whatsapp")

Connexion = psycopg.AsyncConnection[DictRow]


class Fournisseur(Protocol):
    async def statut(self, session: str) -> EtatSession | None: ...
    async def telephone_du_lid(self, session: str, lid: str) -> str | None: ...
    async def telecharger(self, url: str) -> Fichier: ...
    async def deconnecter(self, session: str) -> None: ...


class Depot(Protocol):
    async def deposer(self, chemin: str, contenu: bytes, type_mime: str) -> str: ...


@dataclass(frozen=True)
class Bilan:
    resultat: str  # message, doublon, en_attente, statut, ignore
    fichier: str | None = None  # chemin du fichier déjà déposé, à garder pour un nouvel essai


class Transcrire(Protocol):
    async def transcrire(self, contenu: bytes, type_mime: str, nom: str) -> Transcription: ...


async def recevoir_depuis_file(
    url_bd: str, config: Config, evenement: dict[str, Any], tentative: int, fichier: str | None
) -> Bilan:
    async with (
        httpx.AsyncClient() as http,
        await psycopg.AsyncConnection.connect(url_bd, autocommit=True, row_factory=dict_row) as cx,
    ):
        waha = (
            Waha(http, config.waha_url, config.waha_api_key.get_secret_value())
            if config.waha_api_key is not None
            else None
        )
        depot = (
            Stockage(http, config.supabase_url, config.supabase_service_role_key.get_secret_value())
            if config.supabase_url and config.supabase_service_role_key is not None
            else None
        )
        transcripteur = (
            Transcripteur.regle(
                http,
                config.transcription_api_key.get_secret_value(),
                config.transcription_fournisseur,
                config.transcription_url,
                config.transcription_modele,
            )
            if config.transcription_api_key is not None
            else None
        )
        return await recevoir(cx, waha, depot, evenement, tentative, fichier, transcripteur)


async def recevoir(
    cx: Connexion,
    waha: Fournisseur | None,
    depot: Depot | None,
    donnees: dict[str, Any],
    tentative: int = 0,
    fichier: str | None = None,
    transcripteur: Transcrire | None = None,
) -> Bilan:
    try:
        evenement = lire_evenement(donnees)
    except Refus:
        return Bilan("ignore")
    numero = await (
        await cx.execute(
            "select n.id, n.boutique_id, n.numero, n.statut, n.session_waha, b.organisation_id"
            " from numeros_whatsapp n join boutiques b on b.id = n.boutique_id"
            " where n.session_waha = %s",
            (evenement.session,),
        )
    ).fetchone()
    if numero is None:
        journal.warning("événement WAHA pour une session inconnue : ignoré")
        return Bilan("ignore")
    if numero["statut"] == "supprime":  # sa session est effacée : plus rien ne le concerne
        return Bilan("ignore")
    match evenement.contenu:
        case ChangementStatut() as changement:
            await _changer_statut(cx, waha, numero, changement)
            return Bilan("statut")
        case AccuseReception() as accuse:
            await envoi.noter_accuse(cx, numero["id"], accuse.id, accuse.ack)
            return Bilan("accuse")
        case MessageRecu() as message:
            # Un client à la fois : ses messages sont rangés dans l'ordre, même si le worker
            # mène plusieurs tâches en même temps (verrou Postgres, libéré à la fin).
            async with _un_a_la_fois(cx, f"reception:{evenement.session}:{message.de}"):
                return await _ranger(
                    cx, waha, depot, numero, message, tentative, fichier, transcripteur
                )
        case _:
            return Bilan("ignore")


@asynccontextmanager
async def _un_a_la_fois(cx: Connexion, cle: str) -> AsyncIterator[None]:
    await cx.execute("select pg_advisory_lock(hashtextextended(%s, 0))", (cle,))
    try:
        yield
    finally:
        await cx.execute("select pg_advisory_unlock(hashtextextended(%s, 0))", (cle,))


alerter = envoi.alerter  # une alerte pour la cloche (J29) : journal d'audit, acteur système


# --- État de la session -----------------------------------------------------------------------


async def _changer_statut(
    cx: Connexion, waha: Fournisseur | None, numero: dict[str, Any], changement: ChangementStatut
) -> None:
    couper = False
    async with cx.transaction():
        match changement.statut:
            case "WORKING":
                telephone = telephone_de(changement.moi)
                if telephone is not None and telephone != numero["numero"]:
                    await cx.execute(
                        "update numeros_whatsapp set statut = 'deconnecte' where id = %s",
                        (numero["id"],),
                    )
                    await alerter(cx, numero, "whatsapp_mauvais_numero")
                    couper = True
                else:
                    # Reconnecté : les alertes de connexion de ce numéro sont réglées (J10).
                    await alertes.regler(
                        cx,
                        numero["organisation_id"],
                        ("whatsapp_deconnecte", "whatsapp_passkey", "whatsapp_mauvais_numero"),
                        numero["id"],
                    )
                    # La chauffe commence à la première connexion (âge du numéro, J09).
                    await cx.execute(
                        "update numeros_whatsapp set connecte_le = now(),"
                        " chauffe_depuis = coalesce(chauffe_depuis, now()),"
                        " statut = case when statut = 'pause' then 'pause' else 'connecte' end"
                        " where id = %s",
                        (numero["id"],),
                    )
            case "FAILED" | "STOPPED":
                if numero["statut"] in ("connecte", "pause"):
                    await alerter(cx, numero, "whatsapp_deconnecte", {"etat": changement.statut})
                await cx.execute(
                    "update numeros_whatsapp set statut = 'deconnecte' where id = %s",
                    (numero["id"],),
                )
                if changement.statut == "FAILED":  # J09 : arrêt immédiat, intervention manuelle
                    await envoi.arreter_session_en_echec(cx, numero, datetime.now(UTC))
            case "PASSKEY_REQUIRED" | "PASSKEY_CONFIRMATION_REQUIRED":
                # À signer sur web.whatsapp.com : on compte les connexions qui bloquent ici.
                await alerter(cx, numero, "whatsapp_passkey", {"etat": changement.statut})
            case _:
                pass
        # Plafonnement et blocage des nouveaux contacts (463 / 475), sans redémarrer la session.
        if changement.limites is not None and not couper:
            await envoi.appliquer_limites(cx, numero, changement.limites, datetime.now(UTC))
    if couper and waha is not None:
        try:
            await waha.deconnecter(numero["session_waha"])
        except EchecWaha as e:
            journal.error("session du mauvais numéro non coupée : %s", e)


# --- Message reçu -----------------------------------------------------------------------------


def _nom_de_fichier(message: MessageRecu, type_mime: str) -> str:
    base = re.sub(r"[^A-Za-z0-9_-]", "_", message.id)[:120]
    extension = {"audio/ogg": ".ogg"}.get(type_mime) or mimetypes.guess_extension(type_mime) or ""
    return f"{base}{extension}"


async def _deposer_fichier(
    waha: Fournisseur | None, depot: Depot | None, numero: dict[str, Any], message: MessageRecu
) -> tuple[str | None, Fichier | None]:
    """Le chemin du fichier gardé, et son contenu (pour transcrire un vocal tout de suite)."""
    if message.media_url is None or waha is None:
        return None, None
    try:
        recu = await waha.telecharger(message.media_url)
    except EchecWaha as e:
        journal.warning("fichier reçu non téléchargé : %s", e)
        return None, None
    if depot is None:
        return None, recu
    chemin = f"{numero['boutique_id']}/{numero['id']}/{_nom_de_fichier(message, recu.type_mime)}"
    try:
        return await depot.deposer(chemin, recu.contenu, recu.type_mime), recu
    except EchecStockage as e:
        journal.warning("fichier reçu non gardé : %s", e)
        return None, recu


async def _client(
    cx: Connexion, waha: Fournisseur | None, numero: dict[str, Any], adresse: str
) -> UUID | None:
    lid = adresse if est_lid(adresse) else None
    telephone = telephone_de(adresse)
    if lid is not None:
        ligne = await (
            await cx.execute(
                "select id from clients where boutique_id = %s and wa_lid = %s",
                (numero["boutique_id"], lid),
            )
        ).fetchone()
        if ligne is not None:
            return UUID(str(ligne["id"]))
        if waha is not None:
            try:
                telephone = await waha.telephone_du_lid(numero["session_waha"], lid)
            except EchecWaha as e:
                journal.warning("identifiant caché non traduit : %s", e)
    if telephone is None:
        return None
    async with cx.transaction():
        await cx.execute(
            "insert into clients (boutique_id, telephone) values (%s, %s)"
            " on conflict (boutique_id, telephone) do nothing",
            (numero["boutique_id"], telephone),
        )
        ligne = await (
            await cx.execute(
                "select id, wa_lid from clients where boutique_id = %s and telephone = %s",
                (numero["boutique_id"], telephone),
            )
        ).fetchone()
        if ligne is None:  # impossible : la ligne vient d'être créée ou existait
            return None
        if lid is not None and ligne["wa_lid"] is None:
            await cx.execute("update clients set wa_lid = %s where id = %s", (lid, ligne["id"]))
    return UUID(str(ligne["id"]))


async def _ranger(
    cx: Connexion,
    waha: Fournisseur | None,
    depot: Depot | None,
    numero: dict[str, Any],
    message: MessageRecu,
    tentative: int,
    fichier: str | None,
    transcripteur: Transcrire | None = None,
) -> Bilan:
    if not est_discussion_privee(message.de):
        return Bilan("ignore")  # groupe, chaîne, diffusion, statut : pas un client
    if message.de_moi:
        return await _ranger_du_telephone(cx, waha, numero, message)
    cle = f"waha:{numero['session_waha']}:{message.id}"
    deja = await (
        await cx.execute("select 1 from messages where cle_idempotence = %s", (cle,))
    ).fetchone()
    if deja is not None:
        return Bilan("doublon")
    recu: Fichier | None = None
    if fichier is None:
        fichier, recu = await _deposer_fichier(waha, depot, numero, message)

    client = await _client(cx, waha, numero, message.de)
    if client is None:
        if tentative == 0:
            await alerter(cx, numero, "whatsapp_lid_inconnu")
        return Bilan("en_attente", fichier)

    async with cx.transaction():
        commande = await (
            await cx.execute(
                "select id from commandes where client_id = %s"
                " and statut = any(%s::statut_commande[]) order by recue_le desc limit 1",
                (client, list(STATUTS_EN_COURS)),
            )
        ).fetchone()
        conversation = await (
            await cx.execute(
                "insert into conversations (client_id, numero_id, commande_id, non_lu,"
                " dernier_message_le) values (%s, %s, %s, true, %s)"
                " on conflict (client_id, numero_id) do update set non_lu = true,"
                "  dernier_message_le = greatest(conversations.dernier_message_le,"
                "   excluded.dernier_message_le),"
                "  commande_id = coalesce(excluded.commande_id, conversations.commande_id)"
                " returning id",
                (client, numero["id"], commande["id"] if commande else None, message.recu_le),
            )
        ).fetchone()
        if conversation is None:  # impossible : insert … returning renvoie toujours une ligne
            raise LookupError("conversation non créée")
        contenu = fichier if message.type in ("vocal", "media") else message.texte
        ajoute = await (
            await cx.execute(
                "insert into messages (conversation_id, auteur, type, contenu, latitude,"
                " longitude, ref_externe, cle_idempotence, cree_le)"
                " values (%s, 'client', %s, %s, %s, %s, %s, %s, %s)"
                " on conflict (cle_idempotence) do nothing returning id",
                (
                    conversation["id"],
                    message.type,
                    contenu,
                    message.latitude,
                    message.longitude,
                    message.id,
                    cle,
                    message.recu_le,
                ),
            )
        ).fetchone()
    if ajoute is None:
        return Bilan("doublon")
    texte = message.texte
    if message.type == "vocal" and recu is not None and transcripteur is not None:
        texte = await _transcrire(cx, transcripteur, numero, ajoute["id"], message, recu)
    await suivi.traiter_message_client(
        cx,
        numero=numero,
        conversation_id=conversation["id"],
        client_id=client,
        commande_id=commande["id"] if commande else None,
        message_id=ajoute["id"],
        texte=texte,
        maintenant=datetime.now(UTC),
    )
    return Bilan("message")


async def _ranger_du_telephone(
    cx: Connexion, waha: Fournisseur | None, numero: dict[str, Any], message: MessageRecu
) -> Bilan:
    """Un message écrit depuis le téléphone connecté : affiché dans la boîte commune comme une
    réponse de l'équipe, et l'agent se tait sur cette conversation (reprise en main).

    WhatsApp renvoie aussi l'écho de nos propres envois : on le reconnaît à son identifiant, ou
    au marqueur posé juste avant l'envoi s'il arrive avant que l'identifiant soit rangé. Seules
    les conversations déjà connues sont suivies : les discussions personnelles du téléphone
    n'entrent pas dans Konfirm.
    """
    cle = f"waha:{numero['session_waha']}:{message.id}"
    deja = await (
        await cx.execute(
            "select 1 from messages m join conversations c on c.id = m.conversation_id"
            " where c.numero_id = %s and (m.cle_idempotence = %s or m.ref_externe = %s)",
            (numero["id"], cle, message.id),
        )
    ).fetchone()
    if deja is not None:
        return Bilan("doublon")  # déjà rangé, ou écho d'un message envoyé par Konfirm
    client = await _client_connu(cx, waha, numero, message.de)
    conversation = (
        await (
            await cx.execute(
                "select id from conversations where client_id = %s and numero_id = %s",
                (client, numero["id"]),
            )
        ).fetchone()
        if client is not None
        else None
    )
    if conversation is None:
        return Bilan("ignore")
    # Écho arrivé pendant notre envoi, avant que son identifiant soit rangé.
    en_cours = await (
        await cx.execute(
            "select 1 from file_envoi f join messages m on m.id = f.message_id"
            " where m.conversation_id = %s and f.derniere_erreur = %s",
            (conversation["id"], envoi.ENVOI_COMMENCE),
        )
    ).fetchone()
    if en_cours is not None:
        return Bilan("doublon")
    async with cx.transaction():
        ajoute = await (
            await cx.execute(
                "insert into messages (conversation_id, auteur, type, contenu, latitude,"
                " longitude, statut_envoi, envoye_le, ref_externe, cle_idempotence, cree_le)"
                " values (%s, 'humain', %s, %s, %s, %s, 'envoye', %s, %s, %s, %s)"
                " on conflict (cle_idempotence) do nothing returning id",
                (
                    conversation["id"],
                    message.type,
                    message.texte if message.type in ("texte", "position") else None,
                    message.latitude,
                    message.longitude,
                    message.recu_le,
                    message.id,
                    cle,
                    message.recu_le,
                ),
            )
        ).fetchone()
        if ajoute is None:
            return Bilan("doublon")
        await cx.execute(
            "update conversations set reprise_en_main = true,"
            " dernier_message_le = greatest(dernier_message_le, %s) where id = %s",
            (message.recu_le, conversation["id"]),
        )
        await alertes.regler(cx, numero["organisation_id"], ("humain_requis",), conversation["id"])
    return Bilan("message")


async def _client_connu(
    cx: Connexion, waha: Fournisseur | None, numero: dict[str, Any], adresse: str
) -> UUID | None:
    """Le client de cette adresse s'il existe déjà ; n'en crée jamais."""
    telephone = telephone_de(adresse)
    if est_lid(adresse):
        ligne = await (
            await cx.execute(
                "select id from clients where boutique_id = %s and wa_lid = %s",
                (numero["boutique_id"], adresse),
            )
        ).fetchone()
        if ligne is not None:
            return UUID(str(ligne["id"]))
        if waha is not None:
            try:
                telephone = await waha.telephone_du_lid(numero["session_waha"], adresse)
            except EchecWaha as e:
                journal.warning("identifiant caché non traduit : %s", e)
    if telephone is None:
        return None
    ligne = await (
        await cx.execute(
            "select id from clients where boutique_id = %s and telephone = %s",
            (numero["boutique_id"], telephone),
        )
    ).fetchone()
    return UUID(str(ligne["id"])) if ligne is not None else None


async def _transcrire(
    cx: Connexion,
    transcripteur: Transcrire,
    numero: dict[str, Any],
    message_id: Any,
    message: MessageRecu,
    recu: Fichier,
) -> str | None:
    """Transcrit un vocal, dans la limite du plafond de l'organisation (minutes sur 24 h)."""
    plafond = await (
        await cx.execute(
            "select coalesce((select transcription_minutes_jour from reglages"
            "   where organisation_id = %(o)s), 60) * 60 as secondes,"
            " (select coalesce(sum(m.duree_s), 0) from messages m"
            "   join conversations c on c.id = m.conversation_id"
            "   join numeros_whatsapp n on n.id = c.numero_id"
            "   join boutiques b on b.id = n.boutique_id"
            "   where b.organisation_id = %(o)s and m.transcription is not null"
            "   and m.cree_le > now() - interval '24 hours') as utilisees",
            {"o": numero["organisation_id"]},
        )
    ).fetchone()
    if plafond is None or plafond["utilisees"] >= plafond["secondes"]:
        await alertes.lever(
            cx, numero["organisation_id"], "transcription_plafond", None, None,
            {"minutes": int((plafond or {}).get("secondes", 0)) // 60},
        )  # fmt: skip
        return None
    try:
        resultat = await transcripteur.transcrire(
            recu.contenu, recu.type_mime, _nom_de_fichier(message, recu.type_mime)
        )
    except EchecTranscription as e:
        journal.warning("vocal non transcrit : %s", e)
        return None
    await cx.execute(
        "update messages set transcription = %s, duree_s = %s where id = %s",
        (resultat.texte, resultat.duree_s, message_id),
    )
    return resultat.texte
