"""Protection anti-blocage : fonctions pures, sans base ni réseau.

L'horloge (`maintenant`) et le hasard (`alea`) sont toujours fournis : les tests rejouent des
journées entières avec une horloge simulée, sans attendre. Toutes les valeurs viennent de
`reglages` (le PDF du 1er janv. 2027) ; aucune n'est écrite ici.

Le worker s'en sert pour :
- choisir le numéro d'un nouveau client (règles 4 et 10) ;
- prévoir l'heure d'un envoi (`prochain_creneau`, J0, règles 1-3, 8, 11-20, 22, 27, 41e,
  52-54) ;
- refuser un message interdit (`garde_suivi`, règles 9, 27, 37-39, 41a-41g, 43-44 ;
  `verifier_texte`, règles 28-35) ;
- jouer l'attitude humaine (`gestes`, règles 21-26) ;
- surveiller et sanctionner un numéro (`evaluer`, `sanctions`, `palier_suivant`, règles 5, 6,
  20, 46-55).
"""

import math
import re
import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, Protocol
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from konfirm_integrations.whatsapp import reglages as R

# --- Hasard -----------------------------------------------------------------------------------


class Alea(Protocol):
    def uniform(self, a: float, b: float) -> float: ...
    def random(self) -> float: ...


class AleaMin:
    """Le bas de chaque fourchette : vérifie qu'une heure déjà prévue reste permise."""

    def uniform(self, a: float, b: float) -> float:
        return min(a, b)

    def random(self) -> float:
        return 1.0


# --- Données ----------------------------------------------------------------------------------

BLOQUE_TOUT = frozenset({"arret", "retrait", "repos", "pause"})
BLOQUE_NOUVEAUX = BLOQUE_TOUT | {"sans_nouveaux"}


@dataclass(frozen=True)
class Envoi:
    le: datetime
    nouvelle: bool = False  # message à un inconnu, qui n'a jamais écrit (règles 1, 3, 14 et 17)


@dataclass(frozen=True)
class Restriction:
    type: str
    motif: str
    debut: datetime
    fin: datetime | None = None
    leve_le: datetime | None = None

    def active(self, t: datetime) -> bool:
        return self.leve_le is None and self.debut <= t and (self.fin is None or t < self.fin)


@dataclass(frozen=True)
class Numero:
    chauffe_depuis: datetime | None
    palier: int = 0
    connecte_le: datetime | None = None
    delai_min_s: int = 45
    delai_max_s: int = 120
    restrictions: Sequence[Restriction] = ()
    envois: Sequence[Envoi] = ()  # envoyés et déjà prévus, sur les dernières 25 h au moins


@dataclass(frozen=True)
class Quotas:
    nouvelles_jour: int  # inconnus contactés sur 24 h (règle 1)
    nouvelles_heure: int  # inconnus contactés sur 1 h (règle 3) ; les réponses : aucune limite (2)


@dataclass(frozen=True)
class Demande:
    fuseau: ZoneInfo  # fuseau du client (règle 16)
    nouvelle: bool = False  # on écrit en premier à un inconnu (règles 1, 3, 11, 14 et 17)
    inconnu: bool = False  # le client ne nous a jamais écrit (règle 8)
    automatique: bool = True  # agent ou système ; un humain écrit dès J0
    relance: bool = False  # règles 41e et 52
    message_client_le: datetime | None = None  # on répond à ce message (règle 22)
    # Dernier message du client, même si on lui a déjà répondu ou si une réponse attend en file :
    # dans l'heure qui suit, nos messages ne sont ni premiers messages ni relances (règle 16).
    client_ecrit_le: datetime | None = None
    affilee: bool = False  # 2e message d'affilée dans la conversation (règle 27)
    au_plus_tot: datetime | None = None


@dataclass(frozen=True)
class Creneau:
    a: datetime | None  # None : bloqué jusqu'à une intervention humaine
    motif: str  # la règle qui a fixé l'heure


def actives(n: Numero, t: datetime) -> list[Restriction]:
    return [r for r in n.restrictions if r.active(t)]


# --- Volume (J0, règles 1-3, 52, 54) -----------------------------------------------------------


def palier_de_l_age(chauffe_depuis: datetime | None, t: datetime) -> int:
    if chauffe_depuis is None or t < chauffe_depuis:
        return 0
    jours = (t - chauffe_depuis).days
    return max(i for i, a in enumerate(R.AGE_DES_PALIERS_JOURS) if jours >= a)


def palier_effectif(n: Numero, t: datetime, maintenant: datetime | None = None) -> int:
    """Le palier atteint, sans dépasser celui de l'âge. Pour une heure future, on prévoit au plus
    un cran de plus par jour (règle 5) : l'heure prévue est revérifiée au moment d'envoyer."""
    prevu = n.palier
    if maintenant is not None and t > maintenant:
        prevu += (t - maintenant).days * R.PALIERS_PAR_JOUR_MAX
    return max(0, min(prevu, palier_de_l_age(n.chauffe_depuis, t)))


def facteur_volume(n: Numero, t: datetime) -> float:
    f = 1.0
    for r in actives(n, t):
        if r.type == "ralentir":
            f /= R.FACTEUR_RALENTIR  # règle 52
        elif r.type == "reprise":
            f *= R.VOLUME_REPRISE  # règle 54
    return f


def doublement(n: Numero, t: datetime) -> bool:
    """Règle 2 : délais doublés au-delà de 50 (J1-3), 100 (J4-7) ou 200 (J8-21) messages envoyés
    sur 24 h. Après J21, plus de doublement."""
    if n.chauffe_depuis is None or t < n.chauffe_depuis:
        return False
    jours = (t - n.chauffe_depuis).days
    seuils = [m for j, m in R.DOUBLEMENT_APRES if jours >= j]
    if not seuils or jours > R.DOUBLEMENT_JUSQU_AU_JOUR:
        return False
    return sum(1 for e in n.envois if t - timedelta(hours=24) < e.le <= t) >= seuils[-1]


def facteur_cadence(n: Numero, t: datetime) -> float:
    """Multiplie les intervalles : × 2 si ralenti (52), × 2 au-delà du seuil de la règle 2,
    ÷ débit après une reconnexion (19)."""
    f = 1.0
    if any(r.type == "ralentir" for r in actives(n, t)):
        f *= R.FACTEUR_RALENTIR
    if doublement(n, t):
        f *= R.FACTEUR_DOUBLEMENT
    if n.connecte_le is not None:
        ecoule = t - n.connecte_le - R.SILENCE_APRES_RECONNEXION
        if timedelta(0) <= ecoule < R.REMONTEE_APRES_RECONNEXION:
            part = ecoule / R.REMONTEE_APRES_RECONNEXION
            f /= R.DEBIT_APRES_RECONNEXION + (1 - R.DEBIT_APRES_RECONNEXION) * part
    return f


def quotas(n: Numero, t: datetime, maintenant: datetime | None = None) -> Quotas:
    p, f = palier_effectif(n, t, maintenant), facteur_volume(n, t)
    jour = math.floor(R.INCONNUS_JOUR[p] * f)
    return Quotas(
        nouvelles_jour=jour,
        nouvelles_heure=max(1, math.floor(R.INCONNUS_HEURE[p] * f)) if jour else 0,
    )


def nouvelles_24h(n: Numero, t: datetime) -> int:
    return sum(1 for e in n.envois if e.nouvelle and t - timedelta(hours=24) < e.le <= t)


def bloque_nouveaux(n: Numero, t: datetime) -> bool:
    return any(r.type in BLOQUE_NOUVEAUX for r in actives(n, t))


# --- Choix du numéro (règles 4 et 10) ---------------------------------------------------------


@dataclass(frozen=True)
class Candidat:
    id: str
    numero: Numero
    connecte: bool


def charge(n: Numero, t: datetime) -> float:
    """Part du quota d'inconnus déjà utilisée sur 24 h."""
    q = quotas(n, t).nouvelles_jour
    return math.inf if q == 0 else nouvelles_24h(n, t) / q


def choisir_numero(candidats: Sequence[Candidat], deja: str | None, t: datetime) -> str | None:
    """Le numéro d'un client : toujours le même (10). Sinon, on remplit un numéro avant de passer
    au suivant (4) : le plus chargé de ceux dont le quota d'inconnus n'est pas plein, le premier
    de la liste à égalité. Tous pleins : le moins chargé (le message attend son quota). None :
    aucun numéro utilisable, la commande attend."""
    if deja is not None:
        return deja
    utilisables = [c for c in candidats if c.connecte and not bloque_nouveaux(c.numero, t)]
    if not utilisables:
        return None
    pas_pleins = [c for c in utilisables if charge(c.numero, t) < R.REMPLISSAGE_AVANT_BASCULE]
    if pas_pleins:
        return max(pas_pleins, key=lambda c: charge(c.numero, t)).id
    return min(utilisables, key=lambda c: charge(c.numero, t)).id


# --- Heure d'envoi (règles 1-3, 8, 11-20, 22, 27) ---------------------------------------------


def _apres_quota(dates: list[datetime], quota: int, fenetre: timedelta, t: datetime) -> datetime:
    """Première heure ≥ t où moins de `quota` envois tombent dans la fenêtre glissante."""
    dedans = sorted(d for d in dates if t - fenetre < d <= t)
    if len(dedans) < quota:
        return t
    return dedans[len(dedans) - quota] + fenetre + timedelta(microseconds=1)


def duree_envoi(dates: Iterable[datetime]) -> timedelta:
    """Temps passé à envoyer : périodes d'envois espacés de moins de 15 min (règle 17)."""
    total, debut, avant = timedelta(0), None, None
    for d in sorted(dates):
        if avant is None or d - avant > R.COUPURE_PERIODE:
            if debut is not None and avant is not None:
                total += avant - debut
            debut = d
        avant = d
    if debut is not None and avant is not None:
        total += avant - debut
    return total


def dans_la_plage(t: datetime, fuseau: ZoneInfo) -> datetime:
    """La première heure ≥ t entre 8 h et 21 h chez le client (règle 16)."""
    local = t.astimezone(fuseau)
    if local.hour < R.HEURE_DEBUT:
        local = local.replace(hour=R.HEURE_DEBUT, minute=0, second=0, microsecond=0)
    elif local.hour >= R.HEURE_FIN:
        lendemain = (local + timedelta(days=1)).date()
        local = datetime(
            lendemain.year, lendemain.month, lendemain.day, R.HEURE_DEBUT, tzinfo=fuseau
        )
    return local.astimezone(t.tzinfo) if local.astimezone(t.tzinfo) > t else t


def _serie_courante(dates: list[datetime], t: datetime, coupure: timedelta) -> list[datetime]:
    """Les envois d'affilée juste avant t, sans pause de `coupure` ou plus (règle 14)."""
    serie: list[datetime] = []
    for d in sorted((d for d in dates if d <= t), reverse=True):
        reference = serie[-1] if serie else t
        if reference - d >= coupure:
            break
        serie.append(d)
    return serie


def prochain_creneau(n: Numero, d: Demande, maintenant: datetime, alea: Alea) -> Creneau:
    """L'heure au plus tôt où ce message peut partir, toutes règles respectées."""
    # Tirages faits une seule fois : l'heure prévue ne dérive pas d'un passage à l'autre.
    if d.affilee:
        intervalle = alea.uniform(*R.ESPACEMENT_AFFILEE_S)  # règle 27
    elif d.nouvelle or d.relance:
        bas = max(n.delai_min_s, R.INTERVALLE_NOUVELLE_CONVERSATION_S[0])
        haut = max(n.delai_max_s, R.INTERVALLE_NOUVELLE_CONVERSATION_S[1], bas)
        intervalle = alea.uniform(bas, haut)  # règles 11 et 41e (et réglage, plus prudent)
        if d.nouvelle and d.inconnu:
            intervalle *= alea.uniform(*R.FACTEUR_INCONNU)  # règle 8
    else:
        intervalle = alea.uniform(*R.INTERVALLE_CONVERSATION_OUVERTE_S)  # règle 12
    reponse = timedelta(seconds=alea.uniform(*R.REPONSE_APRES_S))

    # Un humain passe devant les messages du robot encore prévus : seuls comptent pour lui les
    # envois déjà partis (le robot, revérifié au moment d'envoyer, se décale derrière lui).
    toutes = [e.le for e in n.envois if d.automatique or e.le <= maintenant]
    nouvelles = [e.le for e in n.envois if e.nouvelle]
    # Règle 14 : les inconnus font leur propre série ; les réponses, la leur.
    if d.nouvelle:
        serie_de, coupure = nouvelles, timedelta(minutes=R.PAUSE_SERIE_INCONNUS_MIN[0])
        taille_serie = round(alea.uniform(*R.SERIE_INCONNUS))
        pause_serie = timedelta(minutes=alea.uniform(*R.PAUSE_SERIE_INCONNUS_MIN))
    else:
        serie_de, coupure = toutes, timedelta(minutes=R.PAUSE_SERIE_REPONSES_MIN[0])
        taille_serie = round(alea.uniform(*R.SERIE_REPONSES))
        pause_serie = timedelta(minutes=alea.uniform(*R.PAUSE_SERIE_REPONSES_MIN))
    t = max(maintenant, d.au_plus_tot or maintenant)
    motif = "immediat"
    for _ in range(100):
        avant = t
        # J0 : aucun envoi automatique pendant les 24 premières heures du numéro.
        if d.automatique:
            if n.chauffe_depuis is None:
                return Creneau(None, "j0:pas_de_chauffe")
            fin_j0 = n.chauffe_depuis + timedelta(days=R.AGE_DES_PALIERS_JOURS[1])
            if t < fin_j0:
                t, motif = fin_j0, "j0"
        # Arrêts en cours (51-55, WAHA), pauses hors ligne (15), relances en pause si ralenti (52).
        for r in actives(n, t):
            if (
                r.type in BLOQUE_TOUT
                or (d.nouvelle and r.type == "sans_nouveaux")
                or (d.relance and r.type == "ralentir")
            ):
                if r.fin is None:
                    return Creneau(None, f"{r.type}:{r.motif}")
                t, motif = max(t, r.fin), f"{r.type}:{r.motif}"
        # Après une reconnexion : 60 s sans envoi (19).
        if n.connecte_le is not None and t < n.connecte_le + R.SILENCE_APRES_RECONNEXION:
            t, motif = n.connecte_le + R.SILENCE_APRES_RECONNEXION, "regle_19"
        # Réponse au client : 3 à 15 s après son message (22).
        if d.message_client_le is not None and t < d.message_client_le + reponse:
            t, motif = d.message_client_le + reponse, "regle_22"
        # Cadence : intervalle tiré, ralenti ou freiné après reconnexion, 5 s au moins (11-13).
        if toutes:
            ecart = max(intervalle * facteur_cadence(n, t), R.INTERVALLE_MIN_S)
            suivant = max(toutes) + timedelta(seconds=ecart)
            if t < suivant:
                regle = "regle_11" if d.nouvelle else "regle_41e" if d.relance else "regle_12"
                t, motif = suivant, regle
        # Pause après une série : inconnus 10 à 15, réponses 15 à 20 messages (14).
        serie = _serie_courante(serie_de, t, coupure)
        if len(serie) >= taille_serie and t < serie[0] + pause_serie:
            t, motif = serie[0] + pause_serie, "regle_14"
        # Quotas d'inconnus sur 24 h et sur 1 h (1, 3), réduits si ralenti ou en reprise (52, 54).
        # Les réponses n'ont pas de quota (2).
        q = quotas(n, t, maintenant)
        if d.nouvelle:
            if q.nouvelles_jour == 0:
                if n.chauffe_depuis is None:
                    return Creneau(None, "regle_1:pas_de_chauffe")
                age = palier_de_l_age(n.chauffe_depuis, t)
                if age == 0:  # J0 : aucun inconnu ; premier palier à J1
                    jours = R.AGE_DES_PALIERS_JOURS[1]
                    t, motif = n.chauffe_depuis + timedelta(days=jours), "regle_1"
                else:  # ralenti ou en reprise au point de tomber à 0 : on retente plus tard
                    t, motif = t + timedelta(hours=1), "regle_1"
                continue
            for quota, fenetre, regle in (
                (q.nouvelles_jour, timedelta(hours=24), "regle_1"),
                (q.nouvelles_heure, timedelta(hours=1), "regle_3"),
            ):
                limite = _apres_quota(nouvelles, quota, fenetre, t)
                if limite > t:
                    t, motif = limite, regle
            # 6 h d'envoi aux inconnus au plus sur 24 h ; les réponses ne comptent pas (17).
            fenetre_jour = [x for x in nouvelles if t - timedelta(hours=24) < x <= t]
            if duree_envoi([*fenetre_jour, t]) > R.DUREE_ENVOI_INCONNUS_JOUR:
                t, motif = min(fenetre_jour) + timedelta(hours=24, microseconds=1), "regle_17"
        # De 8 h à 21 h, heure du client, pour les premiers messages et les relances (16). Une
        # réponse dans l'heure au message du client n'en est pas une : elle part sans attendre.
        dans_l_echange = (
            d.client_ecrit_le is not None and t <= d.client_ecrit_le + R.REPONSE_DANS_L_ECHANGE
        )
        plage = t if dans_l_echange else dans_la_plage(t, d.fuseau)
        if plage > t:
            t, motif = plage, "regle_16"
        if t == avant:
            return Creneau(t, motif)
    return Creneau(t, motif)


# --- Suivi d'une conversation (règles 9, 27, 37-39, 41, 43-44) --------------------------------


@dataclass(frozen=True)
class MessageConv:
    auteur: str  # client, agent, humain, systeme
    le: datetime
    usage: str | None = None  # nos messages : tiré de la clé d'idempotence
    commande_id: str | None = None


def a_repondu(historique: Sequence[MessageConv], commande_recue_le: datetime | None) -> bool:
    """Le client a écrit au moins une fois pour cette commande (règle 41a)."""
    return any(
        m.auteur == "client" and (commande_recue_le is None or m.le >= commande_recue_le)
        for m in historique
    )


def garde_suivi(
    historique: Sequence[MessageConv],
    usage: str,
    commande_id: str | None,
    commande_recue_le: datetime | None,
    client_stop: bool,
    maintenant: datetime,
) -> str | None:
    """Le motif de refus, ou None si ce message est permis dans cette conversation."""
    bot = sorted((m for m in historique if m.auteur in ("agent", "systeme")), key=lambda m: m.le)
    client = sorted((m for m in historique if m.auteur == "client"), key=lambda m: m.le)
    # 44 : après un stop, un seul message d'excuse, puis plus rien.
    if client_stop:
        excuses = sum(1 for m in bot if m.usage == "excuse")
        return None if usage == "excuse" and excuses < R.EXCUSES_APRES_STOP else "regle_44"
    de_la_commande = [m for m in bot if commande_id is None or m.commande_id == commande_id]
    repondu = a_repondu(historique, commande_recue_le)
    # 9 : pas de premier contact sur une commande de plus de 72 h (elle passe « À traiter »).
    if (
        not de_la_commande
        and not repondu
        and commande_recue_le is not None
        and maintenant - commande_recue_le > R.AGE_MAX_COMMANDE_PREMIER_CONTACT
    ):
        return "regle_9"
    # 43 : après le message de clôture, plus aucun message automatique.
    if any(m.usage == "cloture" for m in de_la_commande):
        return "regle_43"
    # 41g : le rappel demandé par le client part le jour choisi ; ce n'est pas une relance.
    if usage == "report":
        return None
    if not repondu:
        # 39 : aucune relance d'un client qui n'a jamais répondu.
        if usage == "relance":
            return "regle_39"
        # 37 : jamais répondu, un seul message, le premier.
        return "regle_37" if de_la_commande else None
    dernier_client = client[-1].le
    apres = [m for m in bot if m.le > dernier_client]
    # 41c : 2 relances au plus par commande (la 2e seulement s'il a répondu à la 1re).
    relances = sum(1 for m in de_la_commande if m.usage == "relance")
    if usage == "relance" and relances >= R.RELANCES_PAR_COMMANDE:
        return "regle_41c"
    # 38 et 41c : client silencieux (plus d'1 h sans écrire), un seul message par silence.
    if usage == "relance" or maintenant > dernier_client + R.REPONSE_DANS_L_ECHANGE:
        silence = [m for m in apres if m.le > dernier_client + R.REPONSE_DANS_L_ECHANGE]
        if len(silence) >= R.MESSAGES_PAR_SILENCE:
            return "regle_38"
    # 27 : client qui répond, deux messages d'affilée au plus (une rafale : moins de 60 s).
    rafale = 0
    reference = maintenant
    for m in reversed(apres):
        if reference - m.le > timedelta(seconds=60):
            break
        rafale, reference = rafale + 1, m.le
    if rafale >= R.MESSAGES_AFFILEE_MAX:
        return "regle_27"
    return None


def est_affilee(historique: Sequence[MessageConv], maintenant: datetime) -> bool:
    """Le message suit le nôtre de moins de 60 s : 2e d'une rafale (27)."""
    if not historique:
        return False
    dernier = max(historique, key=lambda m: m.le)
    return dernier.auteur != "client" and maintenant - dernier.le <= timedelta(seconds=60)


# --- Contenu (règles 28-35) -------------------------------------------------------------------

# Un lien : avec http(s):// ou www., ou un nom de domaine connu (« boutique.ci/produit »).
_TLD = (
    "com|net|org|info|biz|shop|store|online|site|app|link|africa|io|co|me|ly|gl|at|cc|id|in|"
    "fr|be|ch|ci|sn|cm|ml|bf|ne|tg|bj|ga|cd|cg|gn|td|ma|ke|zm|cf"
)
_LIEN = re.compile(
    rf"(?:https?://|www\.)[^\s]+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:{_TLD})\b(?:/[^\s]*)?",
    re.I,
)
_PHRASE = re.compile(r"[^.!?…]+(?:[.!?…]+|$)")


def _emoji(c: str) -> bool:
    code = ord(c)
    return (
        0x1F000 <= code <= 0x1FAFF
        or 0x2600 <= code <= 0x27BF
        or 0x2B00 <= code <= 0x2BFF
        or unicodedata.category(c) == "So"
    )


def normaliser_texte(texte: str) -> str:
    """Pour comparer deux textes (règle 29) : espaces et casse ignorés."""
    return " ".join(texte.split()).casefold()


def _sans_accents(texte: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", texte) if unicodedata.category(c) != "Mn"
    )


def _hote(lien: str) -> str:
    adresse = lien if "://" in lien else f"http://{lien}"
    hote = (urlsplit(adresse).hostname or "").lower()
    return hote.removeprefix("www.")


def verifier_texte(
    texte: str,
    client_a_repondu: bool,
    domaines_boutique: Iterable[str] = (),
    envoyes_24h: Iterable[str] = (),
    humain: bool = False,
) -> list[str]:
    """Les règles de contenu que ce texte ne respecte pas (liste vide : il peut partir). Un humain
    écrit aussi long qu'il veut : la règle 28 (longueur, nombre de phrases) vise le chatbot."""
    problemes: list[str] = []
    propre = texte.strip()
    if not propre or (not humain and len(propre) > R.LONGUEUR_MAX):
        problemes.append("regle_28_longueur")
    phrases = [p for p in _PHRASE.findall(propre) if p.strip(" .!?…")]
    if not humain and len(phrases) > R.PHRASES_MAX:
        problemes.append("regle_28_phrases")
    if normaliser_texte(propre) in {normaliser_texte(e) for e in envoyes_24h}:
        problemes.append("regle_29")
    if propre.count("?") > R.QUESTIONS_MAX:
        problemes.append("regle_30")
    liens = _LIEN.findall(propre)
    if liens and not client_a_repondu:
        problemes.append("regle_31_avant_reponse")
    if len(liens) > R.LIENS_MAX:
        problemes.append("regle_31_trop_de_liens")
    domaines = [x.lower().removeprefix("www.") for x in domaines_boutique]
    for lien in liens:
        hote = _hote(lien)
        if hote in R.RACCOURCISSEURS:
            problemes.append("regle_31_raccourcisseur")
        elif not any(hote == x or hote.endswith(f".{x}") for x in domaines):
            problemes.append("regle_31_domaine")
    if sum(1 for c in propre if _emoji(c)) > R.EMOJI_MAX:
        problemes.append("regle_33")
    simple = _sans_accents(propre).casefold()
    if any(re.search(rf"\b{re.escape(_sans_accents(m))}", simple) for m in R.MOTS_A_RISQUE):
        problemes.append("regle_34")
    for phrase in phrases:
        lettres = [c for c in phrase if c.isalpha()]
        if len(lettres) >= 4 and all(c.isupper() for c in lettres):
            problemes.append("regle_35")
            break
    return list(dict.fromkeys(problemes))


# --- Attitude humaine (règles 21-26) ----------------------------------------------------------

Action = Literal["vu", "en_ligne", "ecrit", "pause_ecrit", "arret_ecrit", "envoi", "hors_ligne"]


@dataclass(frozen=True)
class Geste:
    action: Action
    attendre_s: float  # attente avant le geste


def _coupures(texte: str, nombre: int) -> list[int]:
    """Où s'arrêter d'écrire (règle 24) : après une fin de phrase ou une virgule, les plus proches
    de parts égales du message ; à défaut, après un espace."""
    candidats = [m.end() for m in re.finditer(r"[.!?…,;:]\s", texte)]
    if len(candidats) < nombre:
        candidats += [m.end() for m in re.finditer(r"\s", texte)]
    choisis: list[int] = []
    for k in range(1, nombre + 1):
        cible = len(texte) * k / (nombre + 1)
        libres = [c for c in candidats if c not in choisis and 0 < c < len(texte)]
        choisis.append(min(libres, key=lambda c: abs(c - cible)) if libres else round(cible))
    return sorted({c for c in choisis if 0 < c < len(texte)})


def gestes(
    texte: str, message_client_le: datetime | None, maintenant: datetime, alea: Alea
) -> list[Geste]:
    """La suite « vu, en ligne, en train d'écrire…, envoi, hors ligne » d'un message. La frappe
    suit la longueur du message (23), s'arrête aux fins de phrase d'un long message (24), et
    l'indicateur est relancé pour ne pas s'éteindre pendant une longue frappe."""
    suite: list[Geste] = []
    if message_client_le is not None:  # 21 : « vu » 2 à 10 s après son message
        vu = message_client_le + timedelta(seconds=alea.uniform(*R.VU_APRES_S))
        suite.append(Geste("vu", max(0.0, (vu - maintenant).total_seconds())))
    suite.append(Geste("en_ligne", 0.0))  # 26 : en ligne seulement autour de l'envoi
    par_caractere = alea.uniform(*R.FRAPPE_MS_PAR_CARACTERE) / 1000
    frappe = min(max(len(texte) * par_caractere, R.FRAPPE_S[0]), R.FRAPPE_S[1])  # 23
    coupures: list[int] = []
    if len(texte) >= R.MESSAGE_LONG:  # 24 : 1 à 3 arrêts dans un long message
        bas, haut = R.PAUSES_FRAPPE
        coupures = _coupures(texte, min(haut, max(bas, round(alea.uniform(bas, haut)))))
    bornes = [0, *coupures, max(len(texte), 1)]
    relance = alea.uniform(*R.RELANCE_FRAPPE_S)
    suite.append(Geste("ecrit", 0.0))
    for k in range(len(bornes) - 1):
        duree = frappe * (bornes[k + 1] - bornes[k]) / bornes[-1]
        while duree > relance + 1:  # un long morceau : l'indicateur est relancé
            suite.append(Geste("ecrit", relance))
            duree -= relance
        if k == len(bornes) - 2:
            suite.append(Geste("arret_ecrit", duree))
        else:
            suite.append(Geste("pause_ecrit", duree))
            suite.append(Geste("ecrit", alea.uniform(*R.PAUSE_FRAPPE_S)))
    suite.append(Geste("envoi", alea.uniform(*R.ARRET_FRAPPE_S)))  # 25
    suite.append(Geste("hors_ligne", alea.uniform(*R.HORS_LIGNE_APRES_S)))  # 26
    return suite


# --- Surveillance et sanctions (règles 5, 6, 20, 46-55) ---------------------------------------

Niveau = Literal["normal", "ralentir", "arreter"]
_RANG: dict[Niveau, int] = {"normal": 0, "ralentir": 1, "arreter": 2}


@dataclass(frozen=True)
class Indicateurs:
    """Les 24 dernières heures d'un numéro."""

    nouvelles: int = 0  # conversations ouvertes par nous, assez anciennes pour avoir répondu
    nouvelles_repondues: int = 0
    envoyes: int = 0
    livres: int = 0  # 2 coches (livré ou lu)
    une_coche: int = 0  # envoyés il y a plus de 6 h, toujours à 1 coche
    stops: int = 0
    deconnexions: int = 0
    recus: int = 0


def _taux(part: int, total: int, seuils: tuple[float, float]) -> Niveau:
    if total < R.ECHANTILLON_MIN:
        return "normal"
    taux = part / total
    return "normal" if taux >= seuils[0] else "ralentir" if taux >= seuils[1] else "arreter"


def _compte(valeur: int, seuils: tuple[int, int]) -> Niveau:
    return "arreter" if valeur >= seuils[1] else "ralentir" if valeur >= seuils[0] else "normal"


def evaluer(ind: Indicateurs) -> tuple[Niveau, list[str]]:
    """Le niveau du numéro (le pire des règles 46 à 50) et les règles en cause."""
    niveaux: dict[str, Niveau] = {
        "regle_46": _taux(ind.nouvelles_repondues, ind.nouvelles, R.TAUX_REPONSE),
        "regle_47": _taux(ind.livres, ind.envoyes, R.TAUX_LIVRAISON),
        "regle_48": _compte(ind.une_coche, R.UNE_COCHE),
        "regle_49": _compte(ind.stops, R.STOPS),
        "regle_50": _compte(ind.deconnexions, R.DECONNEXIONS),
    }
    pire = max(niveaux.values(), key=lambda n: _RANG[n])
    return pire, [r for r, n in niveaux.items() if n == pire and pire != "normal"]


def indicateurs_normaux(ind: Indicateurs) -> bool:
    """Tout est normal, y compris le ratio reçus / envoyés (6) : le palier peut monter (5)."""
    ratio_ok = (
        ind.envoyes < R.ECHANTILLON_MIN
        or ind.recus * 100 >= R.RECUS_POUR_100_ENVOYES_MIN * ind.envoyes
    )
    return evaluer(ind)[0] == "normal" and ratio_ok


@dataclass(frozen=True)
class Sanction:
    type: str
    motif: str
    debut: datetime
    fin: datetime | None
    remise_a_zero: bool = False  # règle 55 : chauffe depuis le début à la fin du retrait


def sanctions(
    niveau: Niveau, motif: str, restrictions: Sequence[Restriction], maintenant: datetime
) -> list[Sanction]:
    """Les arrêts à écrire pour ce niveau (52-55), sans doublon avec ceux en cours."""
    en_cours = {r.type for r in restrictions if r.active(maintenant)}
    if niveau == "normal" or en_cours & {"arret", "retrait", "repos"}:
        return []
    if niveau == "ralentir":
        if "ralentir" in en_cours:
            return []
        return [Sanction("ralentir", motif, maintenant, maintenant + R.DUREE_RALENTIR)]
    arrets_recents = sum(
        1 for r in restrictions
        if r.type in ("repos", "arret") and maintenant - r.debut < R.FENETRE_RETRAIT
    )  # fmt: skip
    if arrets_recents + 1 >= R.ARRETS_AVANT_RETRAIT:  # 55
        fin = maintenant + R.DUREE_RETRAIT
        return [Sanction("retrait", motif, maintenant, fin, remise_a_zero=True)]
    fin_repos = maintenant + R.DUREE_REPOS  # 53, puis 54
    return [
        Sanction("repos", motif, maintenant, fin_repos),
        Sanction("reprise", motif, fin_repos, fin_repos + R.DUREE_REPRISE),
    ]


def palier_suivant(
    palier: int,
    palier_le: datetime | None,
    chauffe_depuis: datetime | None,
    derniere_activite: datetime | None,
    normaux: bool,
    maintenant: datetime,
    montee_par_jour: int = R.PALIERS_PAR_JOUR_MAX,
) -> int:
    """Le palier après ce contrôle : un cran de moins après 72 h sans envoi (20) ; un de plus
    au plus par jour, si l'âge le permet, que le numéro envoie et que tout est normal (5). Au
    palier 0 (J0), le robot n'envoie rien : le passage à J1 n'attend pas d'envoi."""
    if (
        derniere_activite is not None
        and palier > 0
        and maintenant - derniere_activite >= R.INACTIVITE_PALIER_INFERIEUR
        and (palier_le is None or palier_le < derniere_activite + R.INACTIVITE_PALIER_INFERIEUR)
    ):
        return palier - 1
    if (
        normaux
        and min(montee_par_jour, R.PALIERS_PAR_JOUR_MAX) > 0
        and palier < palier_de_l_age(chauffe_depuis, maintenant)
        and (
            palier == 0
            or (
                derniere_activite is not None
                and maintenant - derniere_activite < timedelta(hours=24)
            )
        )
        and (palier_le is None or maintenant - palier_le >= timedelta(hours=24))
    ):
        return palier + 1
    return palier


def pauses_hors_ligne(jour_local: datetime, alea: Alea) -> list[Sanction]:
    """1 à 2 pauses « hors ligne » de 10 à 30 min dans la journée d'envoi (15)."""
    nombre = round(alea.uniform(*R.PAUSES_HORS_LIGNE_JOUR))
    debut_jour = jour_local.replace(hour=R.HEURE_DEBUT, minute=0, second=0, microsecond=0)
    amplitude = (R.HEURE_FIN - R.HEURE_DEBUT) * 3600
    pauses = []
    for i in range(nombre):  # une par moitié de journée : jamais collées
        part = amplitude / nombre
        debut = debut_jour + timedelta(seconds=alea.uniform(i * part, (i + 1) * part - 1800))
        duree = timedelta(minutes=alea.uniform(*R.DUREE_HORS_LIGNE_MIN))
        pauses.append(Sanction("pause", "regle_15", debut, debut + duree))
    return pauses
