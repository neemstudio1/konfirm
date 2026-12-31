"""Réglages anti-blocage WhatsApp : la SEULE liste de valeurs, à comparer au PDF.

Référence : « Règles d'envoi du chatbot Konfirm », 13 déc. 2026 (55 règles). Chaque valeur porte
le numéro de sa règle. Les délais sont toujours tirés au hasard dans la fourchette, jamais fixes.
Une valeur que le PDF ne chiffre pas exactement est marquée « choix Konfirm ».

Les réglages d'un numéro saisis à l'écran (plafond, délais) ne peuvent que rendre plus prudent :
on prend toujours le plus strict des deux.
"""

from datetime import timedelta

# --- 1. Volume -------------------------------------------------------------------------------

# Paliers de chauffe : âge du numéro (jours depuis chauffe_depuis) à partir duquel chaque palier
# est atteint. Palier 0 : J0-3 · 1 : J4-6 · 2 : J7-10 · 3 : J11-30 · 4 : +30 j · 5 : +60 j.
AGE_DES_PALIERS_JOURS = (0, 4, 7, 11, 31, 61)
NOUVELLES_CONVERSATIONS_JOUR = (0, 5, 15, 30, 50, 80)  # règle 1
MESSAGES_JOUR = (10, 30, 80, 150, 250, 300)  # règle 2 (J0 compté comme J1-3)
# Règle 3 : « 3 à 40 selon l'âge (mêmes paliers) ». Valeurs intermédiaires : choix Konfirm.
MESSAGES_HEURE = (3, 5, 10, 20, 30, 40)
REMPLISSAGE_AVANT_BASCULE = 0.80  # règle 4 : 80 % du quota, puis un autre numéro
PALIERS_PAR_JOUR_MAX = 1  # règle 5
RECUS_POUR_100_ENVOYES_MIN = 50  # règle 6 : en dessous, pas de montée de palier

# --- 2. Contacts -----------------------------------------------------------------------------

FACTEUR_INCONNU = (2.0, 2.5)  # règle 8 : délai × 2 à × 2,5 avant d'écrire à un inconnu
AGE_MAX_COMMANDE_PREMIER_CONTACT = timedelta(hours=72)  # règle 9
# Règle 7 : une conversation ouverte par le client ne compte pas comme nouvelle conversation.
# Règle 10 : un client garde toujours le même numéro (une conversation par client et numéro).

# --- 3. Cadence ------------------------------------------------------------------------------

INTERVALLE_NOUVELLE_CONVERSATION_S = (45, 120)  # règle 11
INTERVALLE_CONVERSATION_OUVERTE_S = (8, 30)  # règle 12
INTERVALLE_MIN_S = 5  # règle 13 : jamais moins, quoi qu'il arrive
PAUSE_SERIE_MIN = (5, 15)  # règle 14 : pause de 5 à 15 min…
TAILLE_SERIE = (10, 15)  # … tous les 10 à 15 messages
PAUSES_HORS_LIGNE_JOUR = (1, 2)  # règle 15 : 1 à 2 fois par jour…
DUREE_HORS_LIGNE_MIN = (10, 30)  # … de 10 à 30 min
# Règle 16 : premiers messages et relances de 8 h à 21 h, heure du client. Une réponse dans
# l'heure au message du client (REPONSE_DANS_L_ECHANGE) part à toute heure.
HEURE_DEBUT, HEURE_FIN = 8, 21
DUREE_ENVOI_JOUR = timedelta(hours=6)  # règle 17 : 6 h d'envoi au plus sur 24 h
# Règle 17 : deux envois à moins de 15 min font partie de la même période d'envoi (choix Konfirm).
COUPURE_PERIODE = timedelta(minutes=15)
CONVERSATIONS_SIMULTANEES = 1  # règle 18 : une seule conversation à la fois par numéro
SILENCE_APRES_RECONNEXION = timedelta(seconds=60)  # règle 19 : 60 s sans envoi…
DEBIT_APRES_RECONNEXION = 0.10  # … puis 10 % du débit…
REMONTEE_APRES_RECONNEXION = timedelta(minutes=30)  # … remonté sur 30 min
INACTIVITE_PALIER_INFERIEUR = timedelta(hours=72)  # règle 20

# --- 4. Attitude humaine ---------------------------------------------------------------------

VU_APRES_S = (2, 10)  # règle 21 : « vu » 2 à 10 s après le message du client
REPONSE_APRES_S = (3, 15)  # règle 22 : réponse 3 à 15 s après le message du client
FRAPPE_MS_PAR_CARACTERE = (30, 50)  # règle 23 : « en train d'écrire… », 30 à 50 ms par caractère…
FRAPPE_S = (2, 12)  # … entre 2 et 12 s
PAUSE_FRAPPE_S = (1, 3)  # règle 24 : pause de 1 à 3 s…
PART_PAUSE_FRAPPE = (0.20, 0.30)  # … dans 20 à 30 % des messages longs
MESSAGE_LONG = 150  # règle 24 : caractères à partir desquels un message est long (choix Konfirm)
ARRET_FRAPPE_S = (0.3, 1.0)  # règle 25
HORS_LIGNE_APRES_S = (10, 60)  # règle 26 : en ligne seulement autour des envois
MESSAGES_AFFILEE_MAX = 2  # règle 27 : 2 messages d'affilée au plus…
ESPACEMENT_AFFILEE_S = (2, 5)  # … espacés de 2 à 5 s (jamais moins que la règle 13)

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

# --- 6. Suivi et relances --------------------------------------------------------------------

SANS_REPONSE_MAX_PAR_COMMANDE = 3  # règle 37
MESSAGES_CLIENT_SILENCIEUX_JOUR = 2  # règle 38
# Règle 38 : un message est « à un client silencieux » s'il part plus d'1 h après le dernier
# message du client (ou s'il n'a jamais écrit) ; nos réponses dans l'heure n'en sont pas, et
# elles échappent à la plage horaire de la règle 16 (choix Konfirm).
REPONSE_DANS_L_ECHANGE = timedelta(hours=1)
RELANCES_MAX = 1  # règle 39 : une seule relance…
RELANCE_APRES = timedelta(hours=4)  # … au moins 4 h après le premier message
# Règle 40 : après une relance sans réponse, plus aucun message WhatsApp (règles 37 et 39).
RAPPEL_APRES = timedelta(hours=2)  # règle 41 : un rappel, puis un humain (agent, M5)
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
FACTEUR_RALENTIR = 2  # règle 52 : volumes et cadence divisés par 2…
DUREE_RALENTIR = timedelta(hours=24)  # … pendant 24 h
DUREE_REPOS = timedelta(hours=48)  # règle 53 : repos 48 h, commandes basculées
VOLUME_REPRISE = 0.5  # règle 54 : 50 % du volume…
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
