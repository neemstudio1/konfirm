"""Réglages anti-blocage WhatsApp : la SEULE liste de valeurs, à comparer au PDF.

Référence : « Règles d'envoi du chatbot Konfirm », version du 1er janv. 2027 (55 règles, 17
modifiées par rapport au 13 déc. 2026). Chaque valeur porte le numéro de sa règle. Les délais
sont toujours tirés au hasard dans la fourchette, jamais fixes.
Une valeur que le PDF ne chiffre pas exactement est marquée « choix Konfirm ».

Les délais d'un numéro saisis à l'écran ne peuvent que rendre plus prudent : on prend toujours le
plus strict des deux. Il n'y a pas de limite de messages par jour : tant que le client répond,
on lui répond (règle 2).

Un inconnu est un client qui n'a jamais écrit au numéro : dès qu'il écrit, il ne l'est plus.
"""

from datetime import timedelta

# --- 1. Volume -------------------------------------------------------------------------------

# Paliers de chauffe : âge du numéro (jours depuis chauffe_depuis) à partir duquel chaque palier
# est atteint. 0 : J0 · 1 : J1-3 · 2 : J4-7 · 3 : J8-10 · 4 : J11-17 · 5 : J18-29 · 6 : J30-59 ·
# 7 : J60 et plus. J0, les 24 premières heures : aucun envoi automatique, le commerçant répond
# à la main.
AGE_DES_PALIERS_JOURS = (0, 1, 4, 8, 11, 18, 30, 60)
INCONNUS_JOUR = (0, 5, 10, 20, 30, 40, 60, 80)  # règle 1 : inconnus contactés en premier
INCONNUS_HEURE = (0, 2, 3, 5, 6, 8, 12, 15)  # règle 3 : les réponses ne comptent pas
# Règle 2 : réponses à un client qui répond sans aucune limite. Délais doublés au-delà de tant
# de messages sur 24 h glissantes (choix Konfirm pour « dans la journée ») : (dès le jour,
# messages). J1-3 : 50 · J4-7 : 100 · J8-21 : 200 · ensuite, plus de doublement.
DOUBLEMENT_APRES = ((1, 50), (4, 100), (8, 200))
DOUBLEMENT_JUSQU_AU_JOUR = 21
FACTEUR_DOUBLEMENT = 2
REMPLISSAGE_AVANT_BASCULE = 1.0  # règle 4 : un numéro rempli à 100 % avant le suivant
PALIERS_PAR_JOUR_MAX = 1  # règle 5
RECUS_POUR_100_ENVOYES_MIN = 50  # règle 6 : en dessous, pas de montée de palier

# --- 2. Contacts -----------------------------------------------------------------------------

FACTEUR_INCONNU = (2.0, 2.5)  # règle 8 : délai × 2 à × 2,5 avant d'écrire à un inconnu
AGE_MAX_COMMANDE_PREMIER_CONTACT = timedelta(hours=72)  # règle 9 : au-delà, « À traiter »
# Règle 7 : un client qui écrit en premier n'est pas un inconnu (pas compté dans la règle 1).
# Règle 10 : un client garde toujours le même numéro (une conversation par client et numéro).

# --- 3. Cadence ------------------------------------------------------------------------------

INTERVALLE_NOUVELLE_CONVERSATION_S = (45, 120)  # règle 11
INTERVALLE_CONVERSATION_OUVERTE_S = (8, 30)  # règle 12, y compris d'un client à un autre
INTERVALLE_MIN_S = 5  # règle 13 : jamais moins, quoi qu'il arrive
PAUSE_SERIE_INCONNUS_MIN = (5, 15)  # règle 14 : inconnus, pause de 5 à 15 min…
SERIE_INCONNUS = (10, 15)  # … tous les 10 à 15 messages
PAUSE_SERIE_REPONSES_MIN = (1, 3)  # règle 14 : réponses, pause de 1 à 3 min…
SERIE_REPONSES = (15, 20)  # … tous les 15 à 20 messages
PAUSES_HORS_LIGNE_JOUR = (1, 2)  # règle 15 : 1 à 2 fois par jour…
DUREE_HORS_LIGNE_MIN = (10, 30)  # … de 10 à 30 min
# Règle 16 : premiers messages et relances de 8 h à 21 h, heure du client. Une réponse dans
# l'heure au message du client (REPONSE_DANS_L_ECHANGE) part à toute heure.
HEURE_DEBUT, HEURE_FIN = 8, 21
DUREE_ENVOI_INCONNUS_JOUR = timedelta(hours=6)  # règle 17 : 6 h d'envoi aux inconnus sur 24 h
# Règle 17 : deux envois à moins de 15 min font partie de la même période d'envoi (choix Konfirm).
COUPURE_PERIODE = timedelta(minutes=15)
# Règle 18 : un seul envoi à la fois par numéro ; plusieurs conversations restent ouvertes.
ENVOIS_SIMULTANES = 1
SILENCE_APRES_RECONNEXION = timedelta(seconds=60)  # règle 19 : 60 s sans envoi…
DEBIT_APRES_RECONNEXION = 0.10  # … puis 10 % du débit…
REMONTEE_APRES_RECONNEXION = timedelta(minutes=30)  # … remonté sur 30 min
INACTIVITE_PALIER_INFERIEUR = timedelta(hours=72)  # règle 20

# --- 4. Attitude humaine ---------------------------------------------------------------------

VU_APRES_S = (2, 10)  # règle 21 : « vu » 2 à 10 s après le message du client
REPONSE_APRES_S = (3, 15)  # règle 22 : réponse 3 à 15 s après le message du client
# Règles 23 et 24 : valeurs décidées le 2 janv. 2027 (elles remplacent celles du PDF, trop rapides :
# 30 à 50 ms par caractère, 12 s au plus). La frappe suit vraiment la longueur du message.
FRAPPE_MS_PAR_CARACTERE = (80, 130)  # règle 23 : 8 à 12 caractères par seconde, tirés par message…
FRAPPE_S = (3, 45)  # … entre 3 et 45 s (pauses non comprises)
MESSAGE_LONG = 150  # règle 24 : au-delà, la frappe s'arrête…
PAUSES_FRAPPE = (1, 3)  # … 1 à 3 fois (fin de phrase ou virgule)…
PAUSE_FRAPPE_S = (1, 3)  # … de 1 à 3 s
# WhatsApp efface « en train d'écrire… » au bout d'une vingtaine de secondes : relancé à ce rythme.
RELANCE_FRAPPE_S = (8, 12)
ARRET_FRAPPE_S = (0.3, 1.0)  # règle 25
HORS_LIGNE_APRES_S = (10, 60)  # règle 26 : en ligne seulement autour des envois
MESSAGES_AFFILEE_INCONNU = 1  # règle 27 : premier message à un inconnu, un seul
MESSAGES_AFFILEE_MAX = 2  # règle 27 : client qui répond, 2 messages d'affilée au plus…
ESPACEMENT_AFFILEE_S = (6, 10)  # … espacés de 6 à 10 s

# --- 5. Contenu ------------------------------------------------------------------------------

PHRASES_MAX = 3  # règle 28 : 1 à 3 phrases…
LONGUEUR_MAX = 399  # … moins de 400 caractères
TEXTE_IDENTIQUE_FENETRE = timedelta(hours=24)  # règle 29 : tous clients confondus
QUESTIONS_MAX = 1  # règle 30
LIENS_AVANT_REPONSE, LIENS_MAX = 0, 1  # règle 31 : domaine de la boutique seulement
RACCOURCISSEURS = frozenset(  # règle 31 : jamais de raccourcisseur
    {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rb.gy",
     "shorturl.at", "tiny.cc", "rebrand.ly", "s.id", "lnkd.in", "wa.me"}
)  # fmt: skip
MEDIAS_AVANT_REPONSE = 0  # règle 32
EMOJI_MAX = 1  # règle 33
MOTS_A_RISQUE = ("gratuit", "promo", "gagnez", "urgent", "carte bancaire")  # règle 34
# Règle 35 : aucune phrase entière en majuscules.
# Règle 36 : jamais de groupe, de liste de diffusion ni de message transféré.

# --- 6. Relances et fin d'échange -------------------------------------------------------------
# « A répondu » : le client a écrit au moins une fois pour cette commande (règle 41a).
# Règles 37 à 39 : client qui n'a jamais répondu, le premier message seulement, aucune relance.
# Un message est « à un client silencieux » s'il part plus d'1 h après le dernier message du
# client ; nos réponses dans l'heure n'en sont pas, et elles échappent à la plage horaire de la
# règle 16 (choix Konfirm).
REPONSE_DANS_L_ECHANGE = timedelta(hours=1)
MESSAGES_PAR_SILENCE = 1  # règles 38 et 41c : a déjà répondu, 1 relance par silence, puis 0
RELANCES_PAR_COMMANDE = 2  # règle 41c : la 2e seulement s'il a répondu à la 1re
RELANCE_APRES = timedelta(hours=2)  # règle 41b : 2 h après son dernier message, 8 h-21 h
# Règle 41e : 45 à 120 s entre deux relances (règle 11) ; pas dans le quota d'inconnus.
HUMAIN_APRES = timedelta(hours=4)  # règles 40 et 41f : sans réponse, « À traiter » et appel
# Règle 41g : le rappel demandé par le client part le jour choisi ; ce n'est pas une relance.
REFORMULATIONS_MAX = 1  # règle 42 (agent, M5)
# Règle 43 : après le message de clôture, plus aucun message automatique.

# --- 7. Stop et refus ------------------------------------------------------------------------

EXCUSES_APRES_STOP = 1  # règle 44 : un message d'excuse, puis plus rien, sur tous les numéros
# Règle 45 : client qui dit ne pas avoir commandé : plus aucun message (détecté par l'agent, M5).

# --- 8. Surveillance et arrêt automatique (sur 24 h) -----------------------------------------
# Seuils (ralentir, arrêter). Un taux n'est jugé qu'à partir de ECHANTILLON_MIN envois (choix
# Konfirm : 1 seule absence de réponse sur 2 messages ne doit pas arrêter un numéro).

ECHANTILLON_MIN = 10
TAUX_REPONSE = (0.40, 0.25)  # règle 46 : normal ≥ 40 % · ralentir 25-40 % · arrêter < 25 %
TAUX_LIVRAISON = (0.85, 0.60)  # règle 47 : normal ≥ 85 % · ralentir 60-85 % · arrêter < 60 %
UNE_COCHE_APRES = timedelta(hours=6)  # règle 48 : messages restés à 1 coche plus de 6 h…
UNE_COCHE = (3, 5)  # … normal 0-2 · ralentir 3-4 · arrêter ≥ 5
STOPS = (2, 3)  # règle 49 : normal 0-1 · ralentir 2 · arrêter ≥ 3
DECONNEXIONS = (2, 3)  # règle 50 : normal 0-1 · ralentir 2 · arrêter ≥ 3
ERREURS_ARRET_IMMEDIAT = (401, 403, 429)  # règle 51 : 1 seule = arrêt, intervention manuelle
FACTEUR_RALENTIR = 2  # règle 52 : quotas d'inconnus ÷ 2, délais × 2, relances en pause…
DUREE_RALENTIR = timedelta(hours=24)  # … pendant 24 h
DUREE_REPOS = timedelta(hours=48)  # règle 53 : repos 48 h, commandes basculées
VOLUME_REPRISE = 0.5  # règle 54 : 50 % du quota d'inconnus…
DUREE_REPRISE = timedelta(days=3)  # … pendant 3 jours
ARRETS_AVANT_RETRAIT = 2  # règle 55 : deux arrêts…
FENETRE_RETRAIT = timedelta(days=7)  # … en 7 jours…
DUREE_RETRAIT = timedelta(days=7)  # … numéro retiré 7 jours, puis chauffe depuis le début

# --- Signaux propres à WAHA (fiche J09) -------------------------------------------------------
# Session FAILED : arrêt immédiat et alerte. Erreur 463 : plus aucun nouveau client jusqu'à
# timeEnforcementEnds. messageCapping FIRST_WARNING ou SECOND_WARNING : « Ralentir ».
# CAPPED ou erreur 475 : plus aucun nouveau client jusqu'à cycleEnd. Pour 463 et 475, on ne
# redémarre ni ne reconnecte la session : cela ne lève pas la restriction.

CAPPING_RALENTIR = frozenset({"FIRST_WARNING", "SECOND_WARNING"})
CAPPING_BLOQUE = "CAPPED"
# Sans date fournie par WhatsApp, durée prudente d'un blocage 463 / 475 (choix Konfirm).
DUREE_BLOCAGE_PAR_DEFAUT = timedelta(hours=24)
