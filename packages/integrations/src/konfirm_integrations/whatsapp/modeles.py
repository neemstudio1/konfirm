"""Textes par défaut des messages automatiques de J10 (rappel, relance, report, excuse).

Utilisés quand l'organisation n'a pas ses propres variantes dans modeles_message. Plusieurs
variantes par usage et des champs propres à chaque client ({prenom}, {produit}, {montant},
{numero}) : deux clients ne reçoivent presque jamais le même texte (règle 29). Chaque texte
respecte les règles de contenu du PDF : 1 à 3 phrases, une question au plus, aucun lien, aucun
mot à risque, pas de majuscules criardes.
"""

from collections.abc import Iterable, Mapping

MODELES_PAR_DEFAUT: dict[str, tuple[str, ...]] = {
    # Règle 41 : un seul rappel, 2 h après, quand le client cesse de répondre en cours d'échange.
    "rappel": (
        "{salut}, tu es toujours là ? On attend juste ta réponse pour ta commande {produit}.",
        "{salut}, petit rappel pour ta commande {produit} de {montant} F. On continue ?",
        "{salut}, on n'a pas fini pour ta commande {produit}. Tu peux me répondre quand tu veux ?",
    ),
    # Règle 39 : une seule relance, 4 h après le premier message resté sans réponse.
    "relance": (
        "{salut}, on revient vers toi pour ta commande {produit} de {montant} F. "
        "Tu confirmes la livraison ?",
        "{salut}, ta commande {produit} t'attend toujours. Tu veux qu'on te la livre ?",
        "{salut}, on n'a pas eu ta réponse pour ta commande {produit}. Elle te tente toujours ?",
    ),
    # Report au jour demandé par le client.
    "report": (
        "{salut}, comme convenu, on revient vers toi pour ta commande {produit}. "
        "On peut te livrer aujourd'hui ?",
        "{salut}, c'est le jour que tu nous avais donné pour ta commande {produit}. "
        "Tu es disponible ?",
    ),
    # Règle 44 : après un STOP, un seul message d'excuse, puis plus rien.
    "excuse": (
        "Pardon pour le dérangement {prenom}. On ne t'écrira plus.",
        "C'est noté {prenom}, désolé pour le dérangement. Tu ne recevras plus de message.",
    ),
}

# Avec le prénom d'abord : deux clients reçoivent des textes différents (règle 29).
SALUTS = ("Bonjour {prenom}", "Salut {prenom}", "Re-bonjour {prenom}", "Bonjour")


def rendre(modele: str, champs: Mapping[str, str], rang: int = 0) -> str:
    """Remplit un modèle ; un champ absent est retiré proprement."""
    prenom = champs.get("prenom", "").strip()
    salut = SALUTS[rang % len(SALUTS)] if prenom else "Bonjour"
    valeurs = {
        "prenom": prenom,
        "produit": champs.get("produit", "").strip(),
        "montant": champs.get("montant", "").strip(),
        "numero": champs.get("numero", "").strip(),
        "salut": salut.format(prenom=prenom),
    }
    texte = modele.format(**valeurs)
    texte = texte.replace("commande  ", "commande ").replace(" de  F", "").replace(" ,", ",")
    texte = texte.replace("  ", " ").replace(" .", ".")
    return texte.strip()


def candidats(usage: str, propres: Iterable[str], champs: Mapping[str, str]) -> list[str]:
    """Les textes possibles, ceux de l'organisation d'abord, puis ceux par défaut."""
    modeles = [*propres] or list(MODELES_PAR_DEFAUT.get(usage, ()))
    textes: list[str] = []
    for rang in range(len(SALUTS)):
        for modele in modeles:
            texte = rendre(modele, champs, rang)
            if texte not in textes:
                textes.append(texte)
    return textes
