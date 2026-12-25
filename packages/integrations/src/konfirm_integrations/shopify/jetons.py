"""Jetons d'une boutique, rangés chiffrés dans boutiques, et renouvelés avant chaque appel.

À appeler avec une connexion du serveur (ni le navigateur ni le rôle authenticated ne lisent les
jetons). Si le renouvellement échoue, la boutique passe « à reconnecter » et une alerte est levée.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import httpx
from psycopg import AsyncConnection
from psycopg.rows import dict_row

from konfirm_integrations.chiffrement import Coffre, JetonIllisible
from konfirm_integrations.shopify.oauth import Appli, EchecShopify, Jetons, rafraichir

journal = logging.getLogger("konfirm.shopify")

MARGE = timedelta(minutes=5)


class BoutiqueAReconnecter(Exception):
    """La boutique doit être reconnectée par le marchand (bouton « Reconnecter »)."""


async def enregistrer_jetons(
    cx: AsyncConnection[Any], coffre: Coffre, boutique_id: UUID, jetons: Jetons
) -> None:
    await cx.execute(
        "update boutiques set jeton_acces_chiffre = %s, jeton_expire_le = %s,"
        " jeton_rafraichissement_chiffre = %s, rafraichissement_expire_le = %s,"
        " autorisations = %s where id = %s",
        (
            coffre.chiffrer(jetons.acces),
            jetons.expire_le,
            coffre.chiffrer(jetons.rafraichissement),
            jetons.rafraichissement_expire_le,
            list(jetons.autorisations),
            boutique_id,
        ),
    )


async def marquer_a_reconnecter(cx: AsyncConnection[Any], boutique_id: UUID, raison: str) -> None:
    await cx.execute(
        "update boutiques set etat = 'a_reconnecter' where id = %s and etat = 'connectee'",
        (boutique_id,),
    )
    # Alerte : le journal du serveur part dans Sentry (niveau error). Jamais de jeton ici.
    journal.error("boutique %s à reconnecter : %s", boutique_id, raison)


async def jeton_valide(
    cx: AsyncConnection[Any],
    http: httpx.AsyncClient,
    appli: Appli,
    coffre: Coffre,
    boutique_id: UUID,
    maintenant: datetime | None = None,
) -> tuple[str, str]:
    """(domaine, jeton d'accès) ; le jeton est renouvelé s'il expire dans moins de 5 min.

    La ligne est verrouillée le temps du renouvellement : deux appels en même temps ne
    rafraîchissent qu'une fois (le jeton de rafraîchissement ne sert qu'une fois).
    """
    maintenant = maintenant or datetime.now(UTC)
    curseur = cx.cursor(row_factory=dict_row)
    await curseur.execute(
        "select domaine_shopify, etat, jeton_acces_chiffre, jeton_expire_le,"
        " jeton_rafraichissement_chiffre, rafraichissement_expire_le"
        " from boutiques where id = %s for update",
        (boutique_id,),
    )
    ligne = await curseur.fetchone()
    if ligne is None:
        raise BoutiqueAReconnecter("boutique introuvable")
    domaine: str = ligne["domaine_shopify"]
    etat = ligne["etat"]
    acces = ligne["jeton_acces_chiffre"]
    rafraichissement = ligne["jeton_rafraichissement_chiffre"]
    expire_le = ligne["jeton_expire_le"]
    rafraichissement_expire_le = ligne["rafraichissement_expire_le"]
    if etat != "connectee" or acces is None or rafraichissement is None:
        raise BoutiqueAReconnecter("boutique non connectée")
    try:
        if expire_le is not None and expire_le - maintenant > MARGE:
            return domaine, coffre.dechiffrer(acces)
        if rafraichissement_expire_le is not None and rafraichissement_expire_le <= maintenant:
            raise EchecShopify("jeton de rafraîchissement expiré")
        jetons = await rafraichir(http, appli, domaine, coffre.dechiffrer(rafraichissement))
    except (EchecShopify, JetonIllisible) as e:
        await marquer_a_reconnecter(cx, boutique_id, str(e))
        raise BoutiqueAReconnecter(str(e)) from None
    await enregistrer_jetons(cx, coffre, boutique_id, jetons)
    return domaine, jetons.acces
