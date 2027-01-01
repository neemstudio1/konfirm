"""J10 : suivi des conversations — STOP, « pas commandé », rappel et relance, humain requis.

- Message du client : ses relances en attente sont annulées (il a répondu). Un STOP coupe tout,
  pour toujours et sur tous les numéros du marchand (même téléphone dans une autre boutique) :
  file d'envoi vidée, relances annulées, puis un seul message d'excuse (règle 44). « Je n'ai pas
  commandé » : plus aucun message, commande annulée avec le motif « n'a pas commandé » (règle 45).
  Si un humain a repris la conversation, c'est à lui de répondre : alerte « humain requis ».
- Après chacun de nos messages sur une commande (règles du 1er janv. 2027) :
  - le client n'a jamais répondu pour cette commande : aucune relance (39) ; 4 h après, la
    commande passe « À traiter » et une personne l'appelle (40) ;
  - il a répondu puis s'est tu : une relance 2 h après son dernier message, de 8 h à 21 h chez
    lui, sinon le lendemain dès 8 h (41b) ; 2 relances au plus par commande (41c) ;
  - après une relance sans réponse : 4 h après, « À traiter » et appel, plus de WhatsApp (41f).
- Rappel au jour demandé par le client : `planifier_report` (41g, l'agent l'appellera, M5) ; ce
  n'est pas une relance.
Toutes les relances passent par la file anti-blocage (J09) : rien ne part ici directement.
"""

import logging
from datetime import datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import psycopg
from konfirm_api import alertes
from konfirm_db.commandes import changer_statut
from konfirm_integrations.whatsapp import reglages as R
from konfirm_integrations.whatsapp.anti_blocage import Alea, dans_la_plage, normaliser_texte
from konfirm_integrations.whatsapp.intentions import intention_evidente
from konfirm_integrations.whatsapp.modeles import candidats
from psycopg.rows import DictRow

from konfirm_workers import envoi

journal = logging.getLogger("konfirm.suivi")

Connexion = psycopg.AsyncConnection[DictRow]

# Statuts d'une commande encore en cours (ni livrée, ni perdue).
STATUTS_EN_COURS = (
    "nouvelle",
    "contactee",
    "discussion",
    "a_traiter",
    "confirmee",
    "reportee",
    "liste_attente",
    "injoignable",
    "envoyee",
    "en_livraison",
)
# Une relance ne part que pour une commande encore à confirmer (41a : ni confirmée, ni annulée ;
# « À traiter », liste d'attente et report ont leur propre suite : choix Konfirm).
STATUTS_RELANCE = envoi.STATUTS_A_CONFIRMER
USAGE_DU_TYPE = {"relance": "relance", "report": "report"}
# Nos messages qui n'appellent ni relance ni passage à un humain derrière eux.
SANS_SUIVI = frozenset({"excuse", "cloture", "humain"})
# Annulations en série : 5 commandes annulées en 1 h dans l'organisation (choix Konfirm).
SEUIL_ANNULATIONS = 5
FENETRE_ANNULATIONS = timedelta(hours=1)
HEURE_REPORT = time(9, 0)  # un report « au jour demandé » part à 9 h chez le client


def _fuseau(nom: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(nom or envoi.FUSEAU_PAR_DEFAUT)
    except ZoneInfoNotFoundError:
        return ZoneInfo(envoi.FUSEAU_PAR_DEFAUT)


async def fuseau_du_client(cx: Connexion, client_id: Any) -> ZoneInfo:
    """Le fuseau du marché qui correspond à l'indicatif du client (sinon le premier marché)."""
    ligne = await (
        await cx.execute(
            "select m.fuseau from clients c join boutique_marches bm on bm.boutique_id ="
            " c.boutique_id join marches m on m.id = bm.marche_id where c.id = %s"
            " order by (c.telephone like replace(m.indicatif, ' ', '') || '%%') desc, m.code"
            " limit 1",
            (client_id,),
        )
    ).fetchone()
    return _fuseau(ligne["fuseau"] if ligne else None)


# --- Couper : STOP, pas commandé --------------------------------------------------------------


async def annuler_relances(cx: Connexion, commandes: list[Any], maintenant: datetime) -> int:
    resultat = await cx.execute(
        "update relances_planifiees set annulee_le = %s where commande_id = any(%s)"
        " and envoyee_le is null and annulee_le is null",
        (maintenant, commandes),
    )
    return resultat.rowcount


async def _vider_file(cx: Connexion, clients: list[Any], sauf_excuse: bool = True) -> int:
    """Nos messages automatiques encore en file pour ces clients : abandonnés, jamais envoyés."""
    lignes = await (
        await cx.execute(
            "select f.message_id from file_envoi f join messages m on m.id = f.message_id"
            " join conversations c on c.id = m.conversation_id where c.client_id = any(%s)"
            " and m.auteur in ('agent', 'systeme')"
            " and (not %s or m.cle_idempotence not like 'envoi:excuse:%%')",
            (clients, sauf_excuse),
        )
    ).fetchall()
    ids = [ligne["message_id"] for ligne in lignes]
    if ids:
        await cx.execute("update messages set statut_envoi = 'echec' where id = any(%s)", (ids,))
        await cx.execute("delete from file_envoi where message_id = any(%s)", (ids,))
    return len(ids)


async def couper(
    cx: Connexion, organisation_id: Any, client_id: Any, maintenant: datetime
) -> list[Any]:
    """STOP : le client et tous ceux qui ont son téléphone dans l'organisation. Pour toujours."""
    async with cx.transaction():
        lignes = await (
            await cx.execute(
                "update clients a set stop = true, stop_le = coalesce(a.stop_le, %s)"
                " from boutiques b where b.id = a.boutique_id and b.organisation_id = %s"
                " and (a.id = %s or a.telephone = (select telephone from clients where id = %s))"
                " returning a.id",
                (maintenant, organisation_id, client_id, client_id),
            )
        ).fetchall()
        clients = [ligne["id"] for ligne in lignes]
        await _vider_file(cx, clients)
        commandes = await (
            await cx.execute("select id from commandes where client_id = any(%s)", (clients,))
        ).fetchall()
        await annuler_relances(cx, [c["id"] for c in commandes], maintenant)
    return clients


async def choisir_texte(
    cx: Connexion,
    organisation_id: Any,
    usage: str,
    client_id: Any,
    commande_id: Any,
    maintenant: datetime,
) -> str:
    """Une variante propre au client, jamais déjà envoyée dans les 24 h (règle 29)."""
    infos = await (
        await cx.execute(
            "select cl.nom, p.nom as produit, o.montant, o.numero from clients cl"
            " left join commandes o on o.id = %s left join produits p on p.id = o.produit_id"
            " where cl.id = %s",
            (commande_id, client_id),
        )
    ).fetchone()
    nom = str((infos or {}).get("nom") or "").strip()
    montant = (infos or {}).get("montant")
    champs = {
        "prenom": nom.split()[0] if nom else "",
        "produit": str((infos or {}).get("produit") or ""),
        "montant": f"{montant:,}".replace(",", " ") if isinstance(montant, int) else "",
        "numero": str((infos or {}).get("numero") or ""),
    }
    propres = await (
        await cx.execute(
            "select texte from modeles_message where organisation_id = %s and usage = %s"
            " and langue = 'fr' order by id",
            (organisation_id, usage),
        )
    ).fetchall()
    deja = {normaliser_texte(t) for t in await envoi.textes_24h(cx, organisation_id, maintenant)}
    textes = candidats(usage, [p["texte"] for p in propres], champs)
    for texte in textes:
        if normaliser_texte(texte) not in deja:
            return texte
    return f"{textes[0]} (commande {champs['numero'] or str(commande_id)[:8]})"


async def traiter_message_client(
    cx: Connexion,
    *,
    numero: dict[str, Any],
    conversation_id: Any,
    client_id: Any,
    commande_id: Any,
    message_id: Any,
    texte: str | None,
    maintenant: datetime,
    alea: Alea | None = None,
) -> str:
    """Ce que déclenche un message du client : stop, pas_commande, humain ou message."""
    if commande_id is not None:  # il a répondu : ses relances en attente n'ont plus lieu d'être
        await annuler_relances(cx, [commande_id], maintenant)
    intention = intention_evidente(texte)
    if intention == "stop":
        await couper(cx, numero["organisation_id"], client_id, maintenant)
        excuse = await choisir_texte(
            cx, numero["organisation_id"], "excuse", client_id, commande_id, maintenant
        )
        await envoi.programmer(
            cx,
            boutique_id=numero["boutique_id"],
            client_id=client_id,
            conversation_id=conversation_id,
            commande_id=commande_id,
            usage="excuse",
            texte=excuse,
            reference=f"stop:{message_id}",
            maintenant=maintenant,
            alea=alea,
        )
        journal.info("STOP reçu : client coupé sur tous les numéros")
        return "stop"
    if intention == "pas_commande":
        async with cx.transaction():
            await _vider_file(cx, [client_id], sauf_excuse=False)
            if commande_id is not None:
                await annuler_relances(cx, [commande_id], maintenant)
                await changer_statut(cx, [commande_id], "annulee", "pas_commande", "agent")
        return "pas_commande"
    conversation = await (
        await cx.execute(
            "select reprise_en_main from conversations where id = %s", (conversation_id,)
        )
    ).fetchone()
    if conversation is not None and conversation["reprise_en_main"]:
        await alertes.lever(
            cx, numero["organisation_id"], "humain_requis", "conversation", conversation_id,
            {"raison": "message_client"},
        )  # fmt: skip
        return "humain"
    return "message"


# --- Après chacun de nos messages : relance ou passage à un humain ------------------------------


async def _armer(cx: Connexion, commande_id: Any, type_: str, prevue: datetime) -> None:
    """Une seule échéance en attente par (commande, type) : réarmée tant qu'elle n'est pas
    passée ; une fois faite ou annulée, la suivante prend une nouvelle étape (jamais deux fois)."""
    attente = await (
        await cx.execute(
            "select id from relances_planifiees where commande_id = %s and type = %s"
            " and envoyee_le is null and annulee_le is null",
            (commande_id, type_),
        )
    ).fetchone()
    if attente is not None:
        await cx.execute(
            "update relances_planifiees set prevue_a = %s where id = %s", (prevue, attente["id"])
        )
        return
    await cx.execute(
        "insert into relances_planifiees (commande_id, type, etape, prevue_a)"
        " select %s, %s, coalesce(max(etape), 0) + 1, %s from relances_planifiees"
        " where commande_id = %s and type = %s",
        (commande_id, type_, prevue, commande_id, type_),
    )


async def planifier_suivi(cx: Connexion, message_id: Any, maintenant: datetime) -> str | None:
    """Prévoit la relance (2 h après le dernier message du client) ou le passage « À traiter »
    (4 h sans réponse) d'une commande, après l'un de nos messages (règles 39 à 41g)."""
    ligne = await (
        await cx.execute(
            "select m.auteur::text, m.cle_idempotence, c.id as conversation_id, c.client_id,"
            " c.commande_id, b.organisation_id"
            " from messages m join conversations c on c.id = m.conversation_id"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " join boutiques b on b.id = n.boutique_id where m.id = %s",
            (message_id,),
        )
    ).fetchone()
    if ligne is None or ligne["auteur"] not in ("agent", "systeme"):
        return None
    usage, commande = envoi.lire_cle(ligne["cle_idempotence"])
    commande_id = commande or ligne["commande_id"]
    if usage in SANS_SUIVI or commande_id is None:
        return None
    # 41a : son dernier message pour cette commande (depuis qu'elle est reçue).
    infos = await (
        await cx.execute(
            "select (select max(r.cree_le) from messages r where r.conversation_id = %s"
            "   and r.auteur = 'client' and r.cree_le >= o.recue_le) as dernier_client,"
            " (select count(*) from relances_planifiees p where p.commande_id = o.id"
            "   and p.type = 'relance' and p.envoyee_le is not null) as relances"
            " from commandes o where o.id = %s",
            (ligne["conversation_id"], commande_id),
        )
    ).fetchone()
    if infos is None:
        return None
    dernier_client = infos["dernier_client"]
    if (
        usage in ("relance", "report")  # 41f (et le rappel demandé, resté sans réponse)
        or dernier_client is None  # 40 : jamais répondu, aucune relance (39)
        or infos["relances"] >= R.RELANCES_PAR_COMMANDE  # 41c : plus de relance possible
    ):
        await _armer(cx, commande_id, "humain_4h", maintenant + R.HUMAIN_APRES)
        return "humain_4h"
    # 41b : 2 h après son dernier message, de 8 h à 21 h chez lui, sinon le lendemain dès 8 h.
    fuseau = await fuseau_du_client(cx, ligne["client_id"])
    prevue = dans_la_plage(max(dernier_client + R.RELANCE_APRES, maintenant), fuseau)
    await _armer(cx, commande_id, "relance", prevue)
    return "relance"


async def planifier_report(
    cx: Connexion, commande_id: Any, jour: datetime, maintenant: datetime
) -> datetime:
    """Le client demande qu'on revienne vers lui tel jour : on le relance ce jour-là à 9 h."""
    infos = await (
        await cx.execute("select client_id from commandes where id = %s", (commande_id,))
    ).fetchone()
    if infos is None:
        raise LookupError("commande introuvable")
    fuseau = await fuseau_du_client(cx, infos["client_id"])
    local = jour.astimezone(fuseau)
    prevue = max(datetime.combine(local.date(), HEURE_REPORT, tzinfo=fuseau), maintenant)
    prevue = dans_la_plage(prevue, fuseau)
    etape = await (
        await cx.execute(
            "select coalesce(max(etape), 0) + 1 as e from relances_planifiees"
            " where commande_id = %s and type = 'report'",
            (commande_id,),
        )
    ).fetchone()
    await cx.execute(
        "insert into relances_planifiees (commande_id, type, etape, prevue_a)"
        " values (%s, 'report', %s, %s)",
        (commande_id, etape["e"] if etape else 1, prevue),
    )
    return prevue


async def relancer_dues(
    cx: Connexion, maintenant: datetime, alea: Alea | None = None
) -> dict[str, int]:
    """Met en file les relances et rappels dus, chacun une seule fois ; passe « À traiter » les
    commandes restées 4 h sans réponse (règles 40 et 41f)."""
    bilan = {"envoyees": 0, "annulees": 0, "a_traiter": 0}
    async with cx.transaction():
        dues = await (
            await cx.execute(
                "select r.id, r.type, r.commande_id, o.client_id, o.boutique_id, o.statut::text,"
                " b.organisation_id from relances_planifiees r"
                " join commandes o on o.id = r.commande_id"
                " join boutiques b on b.id = o.boutique_id"
                " where r.prevue_a <= %s and r.envoyee_le is null and r.annulee_le is null"
                " order by r.prevue_a limit 50 for update of r skip locked",
                (maintenant,),
            )
        ).fetchall()
        for r in dues:
            conversation = await (
                await cx.execute(
                    "select c.id, c.reprise_en_main from conversations c"
                    " join numeros_whatsapp n on n.id = c.numero_id"
                    " where c.client_id = %s and n.boutique_id = %s"
                    " order by c.dernier_message_le desc nulls last limit 1",
                    (r["client_id"], r["boutique_id"]),
                )
            ).fetchone()
            reprise = bool(conversation and conversation["reprise_en_main"])
            if r["type"] == "humain_4h":
                fait = not reprise and await envoi.a_traiter(
                    cx, r["organisation_id"], r["commande_id"],
                    conversation["id"] if conversation else None, "sans_reponse_4h",
                )  # fmt: skip
                await cx.execute(
                    "update relances_planifiees set envoyee_le = case when %s then %s end,"
                    " annulee_le = case when %s then null else %s end where id = %s",
                    (fait, maintenant, fait, maintenant, r["id"]),
                )
                bilan["a_traiter" if fait else "annulees"] += 1
                continue
            usage = USAGE_DU_TYPE.get(r["type"])
            statuts = STATUTS_RELANCE if usage == "relance" else STATUTS_EN_COURS
            programme = None
            if usage is not None and r["statut"] in statuts and not reprise:
                texte = await choisir_texte(
                    cx, r["organisation_id"], usage, r["client_id"], r["commande_id"], maintenant
                )
                programme = await envoi.programmer(
                    cx,
                    boutique_id=r["boutique_id"],
                    client_id=r["client_id"],
                    conversation_id=conversation["id"] if conversation else None,
                    commande_id=r["commande_id"],
                    usage=usage,
                    texte=texte,
                    reference=f"relance:{r['id']}",
                    maintenant=maintenant,
                    alea=alea,
                )
            if programme is not None and programme.message_id is not None:
                await cx.execute(
                    "update relances_planifiees set envoyee_le = %s where id = %s",
                    (maintenant, r["id"]),
                )
                bilan["envoyees"] += 1
            else:  # commande finie, humain aux commandes, STOP, règle 37… : rien ne part
                await cx.execute(
                    "update relances_planifiees set annulee_le = %s where id = %s",
                    (maintenant, r["id"]),
                )
                bilan["annulees"] += 1
    return bilan


# --- Annulations en série (cloche) ------------------------------------------------------------


async def annulations_en_serie(cx: Connexion, maintenant: datetime) -> int:
    lignes = await (
        await cx.execute(
            "select b.organisation_id, count(*) as nombre from historique_statuts h"
            " join commandes o on o.id = h.commande_id join boutiques b on b.id = o.boutique_id"
            " where h.nouveau = 'annulee' and h.cree_le > %s"
            " group by b.organisation_id having count(*) >= %s",
            (maintenant - FENETRE_ANNULATIONS, SEUIL_ANNULATIONS),
        )
    ).fetchall()
    for ligne in lignes:
        await alertes.lever(
            cx, ligne["organisation_id"], "annulations_en_serie", None, None,
            {"nombre": ligne["nombre"], "fenetre_minutes": 60},
        )  # fmt: skip
    return len(lignes)
