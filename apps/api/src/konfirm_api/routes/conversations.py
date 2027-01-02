"""J10 : boîte commune des conversations WhatsApp et cloche de notifications.

- GET /conversations?filtre=toutes|non_lues|humain|agent : la liste, la plus récente d'abord.
- GET /conversations/{id} : les messages (vocaux transcrits, positions), la commande et ses
  notes (J07), l'état (reprise en main, attend un humain).
- POST /conversations/{id}/messages : réponse d'un humain. Elle passe par la même file
  anti-blocage que l'agent (J09) : le worker la range et prévoit son heure.
- POST /conversations/{id}/reprise : un humain prend la conversation (l'agent se tait) ou la
  rend à l'agent. POST /conversations/{id}/lu.
- GET /alertes, POST /alertes/vues, POST /alertes/{id}/reglee : la cloche.

Le navigateur n'écrit jamais un message lui-même ; jamais de téléphone complet dans les journaux.
"""

import uuid
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from konfirm_db.droits import Droit
from konfirm_integrations.whatsapp.anti_blocage import verifier_texte
from pydantic import BaseModel, Field

from konfirm_api import alertes
from konfirm_api.file import REPONDRE_HUMAIN
from konfirm_api.routes.shopify import Deposer, deposer
from konfirm_api.securite import Connexion, Membre, bd, exige_droit, journaliser

routeur = APIRouter()

Bd = Annotated[Connexion, Depends(bd)]
Voir = Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_VOIR))]
Gerer = Annotated[Membre, Depends(exige_droit(Droit.COMMANDES_GERER))]
File = Annotated[Deposer, Depends(deposer)]

# Ce que l'écran dit d'un texte refusé par les règles de contenu (PDF anti-blocage).
CONTENU: dict[str, str] = {
    "regle_28_longueur": "Message trop long : moins de 400 caractères",
    "regle_28_phrases": "Trois phrases au plus",
    "regle_30": "Une seule question par message",
    "regle_31_avant_reponse": "Pas de lien tant que le client n’a pas répondu",
    "regle_31_trop_de_liens": "Un seul lien par message",
    "regle_31_domaine": "Seulement un lien vers ta boutique",
    "regle_31_raccourcisseur": "Pas de lien raccourci",
    "regle_33": "Un seul emoji au plus",
    "regle_34": "Évite les mots qui font spam (gratuit, promo, urgent…)",
    "regle_35": "Pas de phrase entière en majuscules",
}

ATTEND_HUMAIN = (
    "exists (select 1 from alertes a where a.objet_id = c.id and a.type = 'humain_requis'"
    " and a.reglee_le is null)"
)


async def _conversation(cx: Connexion, membre: Membre, conversation_id: UUID) -> dict[str, Any]:
    ligne = await (
        await cx.execute(
            "select c.id, c.client_id, c.commande_id, c.reprise_en_main, c.non_lu,"
            " cl.nom as client, cl.telephone, cl.stop, n.libelle as numero, b.nom as boutique,"
            " n.statut = 'supprime' as numero_supprime,"
            " b.domaine_shopify, exists (select 1 from alertes a where a.objet_id = c.id"
            "   and a.type = 'humain_requis' and a.reglee_le is null) as attend_humain,"
            " exists (select 1 from messages r where r.conversation_id = c.id"
            "   and r.auteur = 'client') as client_a_ecrit"
            " from conversations c join clients cl on cl.id = c.client_id"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " join boutiques b on b.id = n.boutique_id"
            " where c.id = %s and b.organisation_id = %s",
            (conversation_id, membre.organisation_id),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation introuvable")
    return ligne


# --- Boîte commune ----------------------------------------------------------------------------


@routeur.get("/conversations")
async def liste(
    membre: Voir,
    cx: Bd,
    filtre: Literal["toutes", "non_lues", "humain", "agent"] = "toutes",
) -> list[dict[str, Any]]:
    conditions = {
        "toutes": "true",
        "non_lues": "c.non_lu",
        "humain": f"({ATTEND_HUMAIN} or c.reprise_en_main)",
        "agent": "not c.reprise_en_main",
    }
    return await (
        await cx.execute(
            "select c.id, c.non_lu, c.reprise_en_main, c.dernier_message_le, c.commande_id,"  # noqa: S608 (conditions fixes)
            " cl.nom as client, cl.telephone, cl.stop, n.libelle as numero, b.nom as boutique,"
            " o.numero as commande, o.statut::text as statut, "
            + ATTEND_HUMAIN
            + " as attend_humain,"
            " d.auteur::text as dernier_auteur, d.type as dernier_type,"
            " left(coalesce(d.transcription, case when d.type in ('texte', 'bouton')"
            "   then d.contenu end), 120) as dernier_texte,"
            " coalesce(d.envoye_le, d.cree_le) as dernier_le"
            " from conversations c join clients cl on cl.id = c.client_id"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " join boutiques b on b.id = n.boutique_id"
            " left join commandes o on o.id = c.commande_id"
            " left join lateral (select * from messages m where m.conversation_id = c.id"
            "   and (m.auteur = 'client' or m.envoye_le is not null"
            "        or exists (select 1 from file_envoi f where f.message_id = m.id))"
            "   order by coalesce(m.envoye_le, m.cree_le) desc limit 1) d on true"
            " where b.organisation_id = %s and " + conditions[filtre] + " order by"
            " coalesce(d.envoye_le, d.cree_le, c.dernier_message_le) desc nulls last limit 100",
            (membre.organisation_id,),
        )
    ).fetchall()


@routeur.get("/conversations/{conversation_id}")
async def fiche(conversation_id: UUID, membre: Voir, cx: Bd) -> dict[str, Any]:
    c = await _conversation(cx, membre, conversation_id)
    messages = await (
        await cx.execute(
            "select m.id, m.auteur::text, m.type,"
            " case when m.type in ('texte', 'bouton', 'modele') then m.contenu end as texte,"
            " m.transcription, m.latitude, m.longitude, m.duree_s, m.statut_envoi,"
            " m.cree_le, m.envoye_le, f.envoyer_apres as prevu_le"
            " from messages m left join file_envoi f on f.message_id = m.id"
            " where m.conversation_id = %s"
            " order by coalesce(m.envoye_le, f.envoyer_apres, m.cree_le)",
            (conversation_id,),
        )
    ).fetchall()
    commande, notes = None, []
    if c["commande_id"] is not None:
        commande = await (
            await cx.execute(
                "select o.id, o.numero, o.statut::text, o.motif, o.montant, o.unites, o.ville,"
                " p.nom as produit from commandes o join produits p on p.id = o.produit_id"
                " where o.id = %s",
                (c["commande_id"],),
            )
        ).fetchone()
        notes = await (
            await cx.execute(
                "select n.id, n.texte, n.cree_le, u.nom as auteur from notes_commande n"
                " left join membres m on m.id = n.auteur_id"
                " left join utilisateurs u on u.id = m.utilisateur_id"
                " where n.commande_id = %s order by n.cree_le",
                (c["commande_id"],),
            )
        ).fetchall()
    return {
        "conversation": {k: v for k, v in c.items() if k != "domaine_shopify"},
        "messages": messages,
        "commande": commande,
        "notes": notes,
    }


class Reponse(BaseModel):
    # Pas de limite à nous : seulement celle de WhatsApp lui-même (65 536 caractères).
    texte: str = Field(min_length=1, max_length=65536)


@routeur.post("/conversations/{conversation_id}/messages", status_code=status.HTTP_202_ACCEPTED)
async def repondre(
    conversation_id: UUID, corps: Reponse, membre: Gerer, cx: Bd, mettre_en_file: File
) -> dict[str, str]:
    """Un humain répond : la file anti-blocage décide de l'heure (cadence, 8 h-21 h…)."""
    c = await _conversation(cx, membre, conversation_id)
    if c["stop"]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ce client a demandé STOP : plus aucun message, sur aucun numéro",
        )
    if c["numero_supprime"]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Le numéro de cette conversation a été supprimé : elle se lit seulement",
        )
    texte = corps.texte.strip()
    if not texte:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Écris un message")
    problemes = verifier_texte(texte, c["client_a_ecrit"], [c["domaine_shopify"]], humain=True)
    if problemes:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, CONTENU.get(problemes[0], problemes[0])
        )
    await mettre_en_file(
        REPONDRE_HUMAIN,
        {"conversation_id": str(conversation_id), "texte": texte, "reference": str(uuid.uuid4())},
    )
    await journaliser(cx, membre, "repondre_whatsapp", "conversation", conversation_id)
    return {"etat": "en_file"}


class Reprise(BaseModel):
    oui: bool


@routeur.post("/conversations/{conversation_id}/reprise")
async def reprendre(
    conversation_id: UUID, corps: Reprise, membre: Gerer, cx: Bd
) -> dict[str, bool]:
    """Un humain prend la conversation (l'agent se tait), ou la rend à l'agent."""
    await _conversation(cx, membre, conversation_id)
    await cx.execute(
        "update conversations set reprise_en_main = %s where id = %s",
        (corps.oui, conversation_id),
    )
    if not corps.oui:  # rendue à l'agent : elle n'attend plus d'humain
        await alertes.regler(cx, membre.organisation_id, ("humain_requis",), conversation_id)
    await journaliser(
        cx, membre, "reprendre_conversation" if corps.oui else "rendre_conversation",
        "conversation", conversation_id,
    )  # fmt: skip
    return {"reprise_en_main": corps.oui}


@routeur.post("/conversations/{conversation_id}/lu")
async def lu(conversation_id: UUID, membre: Gerer, cx: Bd) -> dict[str, bool]:
    await _conversation(cx, membre, conversation_id)
    await cx.execute("update conversations set non_lu = false where id = %s", (conversation_id,))
    return {"non_lu": False}


# --- Cloche -----------------------------------------------------------------------------------


@routeur.get("/alertes")
async def cloche(membre: Voir, cx: Bd) -> dict[str, Any]:
    ouvertes = await (
        await cx.execute(
            "select id, type, gravite::text, objet_type, objet_id, details, vue_le, cree_le"
            " from alertes where organisation_id = %s and reglee_le is null"
            " order by array_position(array['urgent','important','normal'], gravite::text),"
            " cree_le desc limit 50",
            (membre.organisation_id,),
        )
    ).fetchall()
    return {"alertes": ouvertes, "non_vues": sum(1 for a in ouvertes if a["vue_le"] is None)}


@routeur.post("/alertes/vues")
async def vues(membre: Voir, cx: Bd) -> dict[str, int]:
    resultat = await cx.execute(
        "update alertes set vue_le = now() where organisation_id = %s and vue_le is null"
        " and reglee_le is null",
        (membre.organisation_id,),
    )
    return {"vues": resultat.rowcount}


@routeur.post("/alertes/{alerte_id}/reglee")
async def reglee(alerte_id: UUID, membre: Voir, cx: Bd) -> dict[str, str]:
    ligne = await (
        await cx.execute(
            "update alertes set reglee_le = now(), vue_le = coalesce(vue_le, now())"
            " where id = %s and organisation_id = %s and reglee_le is null returning id",
            (alerte_id, membre.organisation_id),
        )
    ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Alerte introuvable ou déjà réglée")
    return {"etat": "reglee"}
