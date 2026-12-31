"""Recette J09 : met 20 messages de test en file et affiche les heures prévues. Rien ne part.

    docker compose exec worker python -m konfirm_workers.essai_envoi <id de la boutique>
    docker compose exec worker python -m konfirm_workers.essai_envoi <id> --age-jours 0
    docker compose exec worker python -m konfirm_workers.essai_envoi <id> --nettoyer

Une boutique fictive « Essai J09 » (même organisation et mêmes marchés que la boutique donnée),
un numéro fictif sans session WAHA et 20 clients fictifs (+225 00 00 00 …, des numéros qui
n'existent pas) sont créés ; les 20 messages passent par la même file que les vrais
(programmer). L'outil refuse de tourner si ENVOI_WHATSAPP_ACTIF est vrai.
"""

import argparse
import asyncio
import random
import sys
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import psycopg
from konfirm_api.config import lire_config
from psycopg.rows import dict_row

from konfirm_workers.envoi import programmer

LIBELLE = "Essai J09"


def ecrire(ligne: str = "") -> None:
    sys.stdout.write(f"{ligne}\n")


NUMERO = "+2250000000900"
SALUTS = ("Bonjour", "Bonsoir", "Salut", "Bonjour à toi", "Coucou")
SUITES = (
    "ta commande de {m} F est bien reçue. Tu confirmes la livraison ?",
    "on a bien reçu ta commande ({m} F). On te livre demain, c'est bon pour toi ?",
    "merci pour ta commande de {m} F. Tu es disponible pour la livraison ?",
    "ta commande ({m} F) est prête. On passe te livrer demain ?",
)


def texte(rang: int) -> str:
    montant = f"{12_500 + 500 * rang:,}".replace(",", " ")
    salut = SALUTS[rang % len(SALUTS)]
    return f"{salut}, {SUITES[rang % len(SUITES)].format(m=montant)}"


DOMAINE = "konfirm-essai-j09.myshopify.com"


async def nettoyer(cx: Any) -> None:
    """Efface la boutique fictive et tout ce qui en dépend (jamais une vraie donnée)."""
    async with cx.transaction():
        # Les conversations de la boutique d'essai, puis leurs messages et leur file.
        await cx.execute(
            "delete from file_envoi where message_id in (select m.id from messages m"
            " join conversations c on c.id = m.conversation_id"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " join boutiques b on b.id = n.boutique_id where b.domaine_shopify = %s)",
            (DOMAINE,),
        )
        await cx.execute(
            "delete from messages where conversation_id in (select c.id from conversations c"
            " join numeros_whatsapp n on n.id = c.numero_id"
            " join boutiques b on b.id = n.boutique_id where b.domaine_shopify = %s)",
            (DOMAINE,),
        )
        await cx.execute(
            "delete from conversations where numero_id in (select n.id from numeros_whatsapp n"
            " join boutiques b on b.id = n.boutique_id where b.domaine_shopify = %s)",
            (DOMAINE,),
        )
        await cx.execute("delete from boutiques where domaine_shopify = %s", (DOMAINE,))


async def essayer(url: str, boutique: str, age_jours: int, effacer: bool) -> None:
    maintenant = datetime.now(UTC)
    async with await psycopg.AsyncConnection.connect(
        url, autocommit=True, row_factory=dict_row
    ) as cx:
        await nettoyer(cx)
        if effacer:
            ecrire("Essai J09 effacé (boutique, numéro, clients et messages fictifs).")
            return
        modele = await (
            await cx.execute("select organisation_id from boutiques where id = %s", (boutique,))
        ).fetchone()
        if modele is None:
            sys.exit("Boutique introuvable.")
        # Une boutique fictive à part : aucun vrai numéro ne peut recevoir ces messages.
        essai = await (
            await cx.execute(
                "insert into boutiques (organisation_id, nom, initiales, domaine_shopify)"
                " values (%s, %s, 'EJ', %s) returning id",
                (modele["organisation_id"], LIBELLE, DOMAINE),
            )
        ).fetchone()
        if essai is None:  # impossible : insert … returning
            sys.exit("Boutique d'essai non créée.")
        await cx.execute(
            "insert into boutique_marches (boutique_id, marche_id)"
            " select %s, marche_id from boutique_marches where boutique_id = %s",
            (essai["id"], boutique),
        )
        palier = sum(1 for a in (0, 4, 7, 11, 31, 61) if a <= age_jours) - 1
        await cx.execute(
            "insert into numeros_whatsapp (boutique_id, libelle, numero, statut, chauffe_depuis,"
            " palier, connecte_le, session_waha) values (%s, %s, %s, 'connecte', %s, %s, %s,"
            " 'kessaij09')",
            (
                essai["id"],
                LIBELLE,
                NUMERO,
                maintenant - timedelta(days=age_jours),
                palier,
                maintenant - timedelta(days=age_jours),
            ),
        )
        fuseau_ligne = await (
            await cx.execute(
                "select m.fuseau from boutique_marches bm join marches m on m.id = bm.marche_id"
                " where bm.boutique_id = %s order by m.code limit 1",
                (essai["id"],),
            )
        ).fetchone()
        fuseau = ZoneInfo(fuseau_ligne["fuseau"] if fuseau_ligne else "Africa/Abidjan")
        ecrire(f"Numéro fictif de {age_jours} jours (palier {palier}) · heures à {fuseau.key}\n")
        ecrire(" n°  heure prévue      écart     texte")
        avant = None
        alea = random.SystemRandom()
        for rang in range(20):
            client = await (
                await cx.execute(
                    "insert into clients (boutique_id, telephone, nom) values (%s, %s, %s)"
                    " returning id",
                    (essai["id"], f"+22500000001{rang:02d}", LIBELLE),
                )
            ).fetchone()
            if client is None:  # impossible : insert … returning
                sys.exit("Client d'essai non créé.")
            p = await programmer(
                cx,
                boutique_id=essai["id"],
                client_id=client["id"],
                usage="premier_contact",
                texte=texte(rang),
                reference=f"essai-j09-{rang}",
                auteur="systeme",
                maintenant=maintenant,
                alea=alea,
            )
            if p.envoyer_apres is None:
                ecrire(f"{rang + 1:>3}  refusé : {p.refus}")
                continue
            local = p.envoyer_apres.astimezone(fuseau)
            ecart = "" if avant is None else f"+{int((p.envoyer_apres - avant).total_seconds())} s"
            ecrire(f"{rang + 1:>3}  {local:%d/%m %H:%M:%S}   {ecart:<9} {texte(rang)[:45]}…")
            avant = p.envoyer_apres
        ecrire(
            "\nRien n'est parti (ENVOI_WHATSAPP_ACTIF=false). Les lignes sont dans file_envoi"
            " (boutique « Essai J09 ») ; efface-les avec --nettoyer."
        )


def principal() -> None:
    lecteur = argparse.ArgumentParser(description="Recette J09 : 20 messages de test en file.")
    lecteur.add_argument("boutique", help="identifiant de la boutique (uuid)")
    lecteur.add_argument("--age-jours", type=int, default=90, help="âge du numéro fictif")
    lecteur.add_argument("--nettoyer", action="store_true", help="effacer l'essai")
    arguments = lecteur.parse_args()
    config = lire_config()
    if config.envoi_whatsapp_actif:
        sys.exit("ENVOI_WHATSAPP_ACTIF est vrai : l'essai refuse de tourner (rien ne doit partir).")
    if config.database_url is None:
        sys.exit("DATABASE_URL manque dans le fichier .env.")
    asyncio.run(
        essayer(
            config.database_url.get_secret_value(),
            arguments.boutique,
            arguments.age_jours,
            arguments.nettoyer,
        )
    )


if __name__ == "__main__":
    principal()
