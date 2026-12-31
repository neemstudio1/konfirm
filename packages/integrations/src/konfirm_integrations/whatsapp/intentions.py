"""Ce que le client dit sans ambiguïté : STOP, ou « je n'ai pas commandé » (J10).

Filet de sécurité par mots-clés, appliqué à chaque message reçu, avant toute IA : ces deux cas
coupent tout, même si l'agent (M5) se trompe ou ne tourne pas. Le refus poli et le client agacé
demandent de comprendre la phrase : ce sera l'agent qui les détecte (M5).
"""

import re
import unicodedata
from typing import Literal

Intention = Literal["stop", "pas_commande"]

# Comparaison sans accents ni majuscules ; espaces et apostrophes simplifiés.
_STOP = (
    r"^\s*stop\s*[.!]*\s*$",
    r"\bstop\b",
    r"\barrete[zr]?\b.*\b(ecrire|message|envoyer|spam)",
    r"\bne m(e|\s)?(ecrivez|ecris|envoyez|envoie|contactez|contacte) plus\b",
    r"\bne plus m(e|\s)?(ecrire|contacter|envoyer)\b",
    r"\blaisse[zr]?[- ]moi tranquille\b",
    r"\b(desabonne|desinscri|unsubscribe)",
    r"\bje ne veux plus (de )?(vos )?(message|recevoir)",
)
_PAS_COMMANDE = (
    r"\b(je n ?ai|j ai) (rien|pas|jamais) (passe (de |une )?)?commande",
    r"\bpas (moi )?(qui ai|qui a) commande",
    r"\bje n ?ai jamais commande",
    r"\bce n ?est pas moi\b.*\bcommande",
    r"\bc ?est pas moi\b.*\bcommande",
    r"\bje n ?ai (rien )?demande\b",
    r"\bje ne connais pas (cette|votre) (commande|boutique)",
)


def _simple(texte: str) -> str:
    sans_accents = "".join(
        c for c in unicodedata.normalize("NFD", texte) if unicodedata.category(c) != "Mn"
    )
    return re.sub(r"[’'`]", " ", sans_accents.casefold())


def intention_evidente(texte: str | None) -> Intention | None:
    """« stop », « pas_commande » ou None (l'agent comprendra le reste)."""
    if not texte:
        return None
    simple = _simple(texte)
    if any(re.search(motif, simple) for motif in _PAS_COMMANDE):
        return "pas_commande"
    if any(re.search(motif, simple) for motif in _STOP):
        return "stop"
    return None
