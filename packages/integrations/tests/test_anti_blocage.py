"""Protection anti-blocage : chaque règle chiffrée du PDF (1er janv. 2027) a son test.

Horloge simulée : on passe `maintenant` ; on n'attend jamais pour de vrai.
"""

import random
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from konfirm_integrations.whatsapp import reglages as R
from konfirm_integrations.whatsapp.anti_blocage import (
    Alea,
    AleaMin,
    Candidat,
    Demande,
    Envoi,
    Geste,
    Indicateurs,
    MessageConv,
    Numero,
    Restriction,
    choisir_numero,
    doublement,
    duree_envoi,
    est_affilee,
    evaluer,
    facteur_cadence,
    garde_suivi,
    gestes,
    indicateurs_normaux,
    palier_de_l_age,
    palier_suivant,
    pauses_hors_ligne,
    prochain_creneau,
    quotas,
    sanctions,
    verifier_texte,
)

ABIDJAN = ZoneInfo("Africa/Abidjan")  # UTC+0
DOUALA = ZoneInfo("Africa/Douala")  # UTC+1
# Un mardi à 10 h, heure d'Abidjan.
T0 = datetime(2027, 1, 5, 10, 0, tzinfo=UTC)


class AleaMax:
    def uniform(self, a: float, b: float) -> float:
        return max(a, b)

    def random(self) -> float:
        return 0.0


def ancien(**kw: object) -> Numero:
    """Un numéro de plus de 60 jours, au dernier palier."""
    base: dict[str, object] = {"chauffe_depuis": T0 - timedelta(days=90), "palier": 7}
    return Numero(**{**base, **kw})  # type: ignore[arg-type]


def s(secondes: float) -> timedelta:
    return timedelta(seconds=secondes)


# --- Le fichier de réglages reprend le PDF -----------------------------------------------------


# Une ligne par règle chiffrée : (règle, valeur du code de réglages, valeur du PDF).
PDF = [
    (1, R.INCONNUS_JOUR, (0, 5, 10, 20, 30, 40, 60, 80)),
    (1, R.AGE_DES_PALIERS_JOURS, (0, 1, 4, 8, 11, 18, 30, 60)),
    (2, R.DOUBLEMENT_APRES, ((1, 50), (4, 100), (8, 200))),
    (2, (R.DOUBLEMENT_JUSQU_AU_JOUR, R.FACTEUR_DOUBLEMENT), (21, 2)),
    (3, R.INCONNUS_HEURE, (0, 2, 3, 5, 6, 8, 12, 15)),
    (4, R.REMPLISSAGE_AVANT_BASCULE, 1.0),
    (5, R.PALIERS_PAR_JOUR_MAX, 1),
    (6, R.RECUS_POUR_100_ENVOYES_MIN, 50),
    (8, R.FACTEUR_INCONNU, (2.0, 2.5)),
    (9, R.AGE_MAX_COMMANDE_PREMIER_CONTACT, timedelta(hours=72)),
    (11, R.INTERVALLE_NOUVELLE_CONVERSATION_S, (45, 120)),
    (12, R.INTERVALLE_CONVERSATION_OUVERTE_S, (8, 30)),
    (13, R.INTERVALLE_MIN_S, 5),
    (14, (R.PAUSE_SERIE_INCONNUS_MIN, R.SERIE_INCONNUS), ((5, 15), (10, 15))),
    (14, (R.PAUSE_SERIE_REPONSES_MIN, R.SERIE_REPONSES), ((1, 3), (15, 20))),
    (15, (R.PAUSES_HORS_LIGNE_JOUR, R.DUREE_HORS_LIGNE_MIN), ((1, 2), (10, 30))),
    (16, (R.HEURE_DEBUT, R.HEURE_FIN), (8, 21)),
    (17, R.DUREE_ENVOI_INCONNUS_JOUR, timedelta(hours=6)),
    (18, R.ENVOIS_SIMULTANES, 1),
    (19, R.SILENCE_APRES_RECONNEXION, timedelta(seconds=60)),
    (19, (R.DEBIT_APRES_RECONNEXION, R.REMONTEE_APRES_RECONNEXION), (0.10, timedelta(minutes=30))),
    (20, R.INACTIVITE_PALIER_INFERIEUR, timedelta(hours=72)),
    (21, R.VU_APRES_S, (2, 10)),
    (22, R.REPONSE_APRES_S, (3, 15)),
    # 23 et 24 : valeurs décidées le 2 janv. 2027 (plus lentes que le PDF, qui plafonnait à 12 s)
    (23, (R.FRAPPE_MS_PAR_CARACTERE, R.FRAPPE_S), ((80, 130), (3, 45))),
    (24, (R.MESSAGE_LONG, R.PAUSES_FRAPPE, R.PAUSE_FRAPPE_S), (150, (1, 3), (1, 3))),
    (24, R.RELANCE_FRAPPE_S, (8, 12)),
    (25, R.ARRET_FRAPPE_S, (0.3, 1.0)),
    (26, R.HORS_LIGNE_APRES_S, (10, 60)),
    (27, (R.MESSAGES_AFFILEE_INCONNU, R.MESSAGES_AFFILEE_MAX), (1, 2)),
    (27, R.ESPACEMENT_AFFILEE_S, (6, 10)),
    (28, (R.PHRASES_MAX, R.LONGUEUR_MAX), (3, 399)),
    (29, R.TEXTE_IDENTIQUE_FENETRE, timedelta(hours=24)),
    (30, R.QUESTIONS_MAX, 1),
    (31, (R.LIENS_AVANT_REPONSE, R.LIENS_MAX), (0, 1)),
    (32, R.MEDIAS_AVANT_REPONSE, 0),
    (33, R.EMOJI_MAX, 1),
    (34, R.MOTS_A_RISQUE, ("gratuit", "promo", "gagnez", "urgent", "carte bancaire")),
    (38, R.MESSAGES_PAR_SILENCE, 1),
    (40, R.HUMAIN_APRES, timedelta(hours=4)),
    (41, (R.RELANCE_APRES, R.RELANCES_PAR_COMMANDE), (timedelta(hours=2), 2)),
    (42, R.REFORMULATIONS_MAX, 1),
    (44, R.EXCUSES_APRES_STOP, 1),
    (46, R.TAUX_REPONSE, (0.40, 0.25)),
    (47, R.TAUX_LIVRAISON, (0.85, 0.60)),
    (48, (R.UNE_COCHE_APRES, R.UNE_COCHE), (timedelta(hours=6), (3, 5))),
    (49, R.STOPS, (2, 3)),
    (50, R.DECONNEXIONS, (2, 3)),
    (51, R.ERREURS_ARRET_IMMEDIAT, (401, 403, 429)),
    (52, (R.FACTEUR_RALENTIR, R.DUREE_RALENTIR), (2, timedelta(hours=24))),
    (53, R.DUREE_REPOS, timedelta(hours=48)),
    (54, (R.VOLUME_REPRISE, R.DUREE_REPRISE), (0.5, timedelta(days=3))),
    (55, (R.ARRETS_AVANT_RETRAIT, R.FENETRE_RETRAIT), (2, timedelta(days=7))),
    (55, R.DUREE_RETRAIT, timedelta(days=7)),
]


@pytest.mark.parametrize(("regle", "code", "pdf"), PDF)
def test_reglages_identiques_au_pdf(regle: int, code: object, pdf: object) -> None:
    assert code == pdf, f"règle {regle}"


# --- 1. Volume ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("jours", "palier"), [(0, 0), (1, 1), (3, 1), (4, 2), (7, 2), (8, 3), (10, 3), (11, 4),
                          (17, 4), (18, 5), (29, 5), (30, 6), (59, 6), (60, 7), (400, 7)],
)  # fmt: skip
def test_paliers_selon_l_age(jours: int, palier: int) -> None:
    assert palier_de_l_age(T0 - timedelta(days=jours), T0) == palier


def test_j0_aucun_envoi_automatique_pendant_24_h() -> None:
    neuf = Numero(chauffe_depuis=T0)
    premier = prochain_creneau(neuf, Demande(ABIDJAN, nouvelle=True, inconnu=True), T0, AleaMin())
    assert premier.a is not None and premier.a >= T0 + timedelta(days=1)
    # même une réponse de l'agent attend la fin de J0…
    reponse = prochain_creneau(neuf, Demande(ABIDJAN, message_client_le=T0), T0, AleaMin())
    assert (reponse.a, reponse.motif) == (T0 + timedelta(days=1), "j0")
    # … mais le commerçant répond lui-même tout de suite
    humain = Demande(ABIDJAN, message_client_le=T0, automatique=False)
    assert prochain_creneau(neuf, humain, T0, AleaMin()).a == T0 + s(3)


def test_regle_1_quota_d_inconnus_par_palier() -> None:
    for palier, attendu in enumerate(R.INCONNUS_JOUR):
        assert quotas(ancien(palier=palier), T0).nouvelles_jour == attendu
    # de J1 à J3 : 5 inconnus sur 24 h glissantes, pas un de plus
    n = Numero(
        chauffe_depuis=T0 - timedelta(days=2),
        palier=1,
        envois=[Envoi(T0 - timedelta(hours=h), nouvelle=True) for h in (20, 15, 10, 5, 1)],
    )
    creneau = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True), T0, AleaMin())
    assert creneau.a is not None and creneau.a > T0 - timedelta(hours=20) + timedelta(hours=24)
    assert creneau.motif == "regle_1"
    # un client qui écrit n'est pas un inconnu : on lui répond tout de suite (règles 2 et 7)
    reponse = prochain_creneau(n, Demande(ABIDJAN, message_client_le=T0), T0, AleaMin())
    assert reponse.a == T0 + s(3)


def test_regle_2_reponses_sans_limite_delais_doubles_apres_un_seuil() -> None:
    # J2 : 50 messages en 24 h, le dernier à l'instant : la réponse part, délai doublé (8 s × 2)
    cinquante = [Envoi(T0 - timedelta(minutes=10 * i)) for i in range(50)]
    jeune = Numero(chauffe_depuis=T0 - timedelta(days=2), palier=1, envois=cinquante)
    assert doublement(jeune, T0) and facteur_cadence(jeune, T0) == 2
    creneau = prochain_creneau(jeune, Demande(ABIDJAN), T0, AleaMin())
    assert (creneau.a, creneau.motif) == (T0 + s(16), "regle_12")
    # 49 messages : pas encore ; J4-7 : seuil à 100 ; après J21 : plus jamais
    assert not doublement(Numero(T0 - timedelta(days=2), 1, envois=cinquante[1:]), T0)
    assert not doublement(Numero(T0 - timedelta(days=5), 2, envois=cinquante), T0)
    cent = [Envoi(T0 - timedelta(minutes=5 * i)) for i in range(200)]
    assert doublement(Numero(T0 - timedelta(days=21), 5, envois=cent), T0)
    assert not doublement(Numero(T0 - timedelta(days=22), 5, envois=cent), T0)
    # aucune limite : 500 messages en 24 h sur un vieux numéro, la réponse part quand même
    beaucoup = ancien(envois=[Envoi(T0 - s(150 * i)) for i in range(1, 501)])
    assert prochain_creneau(beaucoup, Demande(ABIDJAN), T0, AleaMin()).a == T0


def test_regle_3_inconnus_par_heure_les_reponses_ne_comptent_pas() -> None:
    debut = T0 - timedelta(minutes=59)
    quinze = [Envoi(debut + s(200 * i), nouvelle=True) for i in range(15)]
    n = ancien(envois=quinze)
    assert quotas(n, T0).nouvelles_heure == 15
    creneau = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True), T0, AleaMin())
    assert creneau.a is not None and creneau.a > debut + timedelta(hours=1)
    assert creneau.motif == "regle_3"
    assert prochain_creneau(n, Demande(ABIDJAN), T0, AleaMin()).a == T0


def test_regle_4_remplir_un_numero_avant_le_suivant_et_regle_10_meme_numero() -> None:
    def avec(n: int) -> Numero:
        return ancien(envois=[Envoi(T0 - timedelta(hours=1), nouvelle=True)] * n)

    vide, entame, plein = avec(0), avec(30), avec(80)  # 80 inconnus par jour au dernier palier
    # on continue de remplir le numéro déjà entamé, jusqu'à 100 %…
    candidats = [Candidat("vide", vide, True), Candidat("entame", entame, True)]
    assert choisir_numero(candidats, None, T0) == "entame"
    assert choisir_numero([Candidat("presque", avec(79), True), *candidats], None, T0) == "presque"
    # … puis on passe au suivant ; à égalité, le premier de la liste
    assert choisir_numero([Candidat("plein", plein, True), *candidats], None, T0) == "entame"
    assert choisir_numero([Candidat("a", vide, True), Candidat("b", vide, True)], None, T0) == "a"
    # tous pleins : le moins chargé, le message attendra son quota
    deux_pleins = [Candidat("p1", plein, True), Candidat("p2", avec(85), True)]
    assert choisir_numero(deux_pleins, None, T0) == "p1"
    # un client déjà en conversation reste sur son numéro, même plein
    assert choisir_numero(candidats, "plein", T0) == "plein"
    # aucun numéro connecté : la commande attend
    assert choisir_numero([Candidat("x", vide, False)], None, T0) is None
    # un numéro qui n'a plus le droit d'écrire à de nouveaux clients n'est pas choisi
    bloque = ancien(restrictions=[Restriction("sans_nouveaux", "erreur_463", T0, None)])
    deux = [Candidat("b", bloque, True), Candidat("l", vide, True)]
    assert choisir_numero(deux, None, T0) == "l"


def test_regle_5_un_palier_par_jour_seulement_si_tout_est_normal() -> None:
    chauffe = T0 - timedelta(days=20)  # l'âge permet le palier 5
    actif = T0 - timedelta(hours=1)
    assert palier_suivant(1, T0 - timedelta(hours=25), chauffe, actif, True, T0) == 2
    assert palier_suivant(1, T0 - timedelta(hours=5), chauffe, actif, True, T0) == 1  # déjà monté
    assert palier_suivant(1, None, chauffe, actif, False, T0) == 1  # indicateurs anormaux
    assert palier_suivant(5, None, chauffe, actif, True, T0) == 5  # l'âge ne permet pas plus
    assert palier_suivant(1, None, chauffe, actif, True, T0, montee_par_jour=0) == 1
    # J0 → J1 sans envoi : au palier 0, le robot n'a pas le droit d'envoyer
    assert palier_suivant(0, None, T0 - timedelta(hours=25), None, True, T0) == 1
    assert palier_suivant(1, None, chauffe, None, True, T0) == 1  # ensuite, il faut envoyer


def test_regle_6_ratio_recus_envoyes() -> None:
    assert indicateurs_normaux(Indicateurs(envoyes=100, recus=50, livres=100))
    assert not indicateurs_normaux(Indicateurs(envoyes=100, recus=49, livres=100))


# --- 2. Contacts -------------------------------------------------------------------------------


def test_regle_8_delai_plus_long_pour_un_inconnu() -> None:
    n = ancien(envois=[Envoi(T0)])
    connu = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True), T0, AleaMin())
    inconnu = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True, inconnu=True), T0, AleaMin())
    assert connu.a == T0 + s(45)
    assert inconnu.a == T0 + s(45 * 2.0)
    au_pire = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True, inconnu=True), T0, AleaMax())
    assert au_pire.a == T0 + s(120 * 2.5)


def test_regle_9_pas_de_premier_contact_apres_72_h() -> None:
    assert garde_suivi([], "premier_contact", "c1", T0 - timedelta(hours=73), False, T0) == (
        "regle_9"
    )
    assert garde_suivi([], "premier_contact", "c1", T0 - timedelta(hours=71), False, T0) is None
    # si le client a écrit lui-même, ce n'est plus un premier contact
    client = [MessageConv("client", T0 - timedelta(minutes=1))]
    assert garde_suivi(client, "reponse", "c1", T0 - timedelta(days=5), False, T0) is None


# --- 3. Cadence --------------------------------------------------------------------------------


def test_regles_11_12_13_intervalles() -> None:
    n = ancien(envois=[Envoi(T0)])
    cas: list[tuple[Alea, bool, int]] = [(AleaMin(), True, 45), (AleaMax(), True, 120)]
    cas.append((AleaMin(), False, 8))
    for alea, nouvelle, attendu in [*cas, (AleaMax(), False, 30)]:
        creneau = prochain_creneau(n, Demande(ABIDJAN, nouvelle=nouvelle), T0, alea)
        assert creneau.a == T0 + s(attendu)
    # 27 : le 2e message d'affilée, 6 à 10 s après le premier
    rafale = prochain_creneau(n, Demande(ABIDJAN, affilee=True), T0, AleaMin())
    assert rafale.a == T0 + s(6)
    # 41e : 45 à 120 s entre deux relances, comme pour un premier message
    relance = prochain_creneau(n, Demande(ABIDJAN, relance=True), T0, AleaMin())
    assert (relance.a, relance.motif) == (T0 + s(45), "regle_41e")
    # un délai plus prudent saisi à l'écran est respecté
    lent = ancien(envois=[Envoi(T0)], delai_min_s=90, delai_max_s=200)
    assert prochain_creneau(lent, Demande(ABIDJAN, nouvelle=True), T0, AleaMin()).a == T0 + s(90)


def test_regle_14_pause_apres_une_serie() -> None:
    # Réponses : 1 à 3 min de pause tous les 15 à 20 messages.
    reponses = [Envoi(T0 - s(10 * (14 - i))) for i in range(15)]  # 15 envois, 10 s d'écart
    creneau = prochain_creneau(ancien(envois=reponses), Demande(ABIDJAN), T0, AleaMin())
    assert (creneau.a, creneau.motif) == (T0 + timedelta(minutes=1), "regle_14")
    quatorze = prochain_creneau(ancien(envois=reponses[1:]), Demande(ABIDJAN), T0, AleaMin())
    assert quatorze.a == T0 + s(8)
    # Inconnus : 5 à 15 min de pause tous les 10 à 15 messages.
    inconnus = [Envoi(T0 - s(60 * (9 - i)), nouvelle=True) for i in range(10)]
    n = ancien(envois=inconnus)
    creneau = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True), T0, AleaMin())
    assert (creneau.a, creneau.motif) == (T0 + timedelta(minutes=5), "regle_14")


def test_regle_15_pauses_hors_ligne() -> None:
    jour = datetime(2027, 1, 5, tzinfo=ABIDJAN)
    for graine in range(30):
        pauses = pauses_hors_ligne(jour, random.Random(graine))
        assert 1 <= len(pauses) <= 2
        for p in pauses:
            assert p.fin is not None
            assert timedelta(minutes=10) <= p.fin - p.debut <= timedelta(minutes=30)
            assert p.debut.hour >= 8 and p.fin.hour < 21


def test_regle_16_aucun_envoi_a_22_h_heure_du_client() -> None:
    a_22h_douala = datetime(2027, 1, 5, 21, 0, tzinfo=UTC)  # 22 h à Douala (UTC+1)
    creneau = prochain_creneau(ancien(), Demande(DOUALA), a_22h_douala, AleaMin())
    assert creneau.a is not None
    local = creneau.a.astimezone(DOUALA)
    assert (local.day, local.hour, local.minute) == (6, 8, 0)
    assert creneau.motif == "regle_16"
    # 7 h du matin à Abidjan : attendre 8 h
    tot = prochain_creneau(ancien(), Demande(ABIDJAN), T0.replace(hour=7), AleaMin())
    assert tot.a == T0.replace(hour=8)


def test_regle_16_une_reponse_au_client_part_meme_avant_8_h() -> None:
    # Le client écrit à 6 h 31 (Abidjan) : la réponse part de suite, pas à 8 h.
    a_6h31 = T0.replace(hour=6, minute=31)
    reponse = prochain_creneau(
        ancien(), Demande(ABIDJAN, client_ecrit_le=a_6h31), a_6h31 + s(30), AleaMin()
    )
    assert reponse.a == a_6h31 + s(30)
    assert reponse.motif != "regle_16"
    # Plus d'une heure après son message, ce n'est plus une réponse : on attend 8 h.
    tard = prochain_creneau(
        ancien(), Demande(ABIDJAN, client_ecrit_le=T0.replace(hour=5)), a_6h31, AleaMin()
    )
    assert tard.a == T0.replace(hour=8)
    assert tard.motif == "regle_16"


def test_regle_17_six_heures_d_envoi_aux_inconnus_par_jour() -> None:
    # un inconnu toutes les 10 min depuis 6 h : une seule période de 6 h
    envois = [Envoi(T0 - timedelta(minutes=10 * i), nouvelle=True) for i in range(37)]
    assert duree_envoi(e.le for e in envois) == timedelta(hours=6)
    n = ancien(envois=envois)
    creneau = prochain_creneau(n, Demande(ABIDJAN, nouvelle=True), T0 + s(30), AleaMin())
    assert creneau.a is not None and creneau.a > T0 + timedelta(hours=17)
    # les réponses ne comptent pas
    assert prochain_creneau(n, Demande(ABIDJAN), T0 + s(30), AleaMin()).a == T0 + s(30)


def test_regle_19_apres_une_reconnexion() -> None:
    n = ancien(connecte_le=T0)
    creneau = prochain_creneau(n, Demande(ABIDJAN), T0, AleaMin())
    assert creneau.a == T0 + s(60)
    # puis 10 % du débit : les intervalles sont 10 fois plus longs, et remontent en 30 min
    assert facteur_cadence(n, T0 + s(60)) == pytest.approx(10)
    assert facteur_cadence(n, T0 + s(60) + timedelta(minutes=15)) == pytest.approx(1 / 0.55)
    assert facteur_cadence(n, T0 + s(60) + timedelta(minutes=31)) == 1


def test_regle_20_palier_inferieur_apres_72_h_sans_envoi() -> None:
    chauffe = T0 - timedelta(days=40)
    silence = T0 - timedelta(hours=73)
    assert palier_suivant(4, T0 - timedelta(days=10), chauffe, silence, True, T0) == 3
    # une seule fois par période de silence, et pas de remontée tant qu'il n'envoie pas
    assert palier_suivant(3, T0 - timedelta(hours=1), chauffe, silence, True, T0) == 3


# --- 4. Attitude humaine -----------------------------------------------------------------------


def _frappe(suite: list[Geste]) -> tuple[float, float]:
    """(temps passé à écrire, temps des pauses), du premier « écrit » à l'envoi."""
    debut = next(i for i, g in enumerate(suite) if g.action == "ecrit")
    fin = next(i for i, g in enumerate(suite) if g.action == "envoi")
    pauses = sum(
        g.attendre_s for i, g in enumerate(suite[debut + 1 : fin], debut + 1)
        if g.action == "ecrit" and suite[i - 1].action == "pause_ecrit"
    )  # fmt: skip
    total = sum(g.attendre_s for g in suite[debut + 1 : fin])
    return total - pauses, pauses


def test_regles_21_a_26_gestes_humains() -> None:
    court = gestes("Bonjour, ta commande est prête.", T0, T0, AleaMin())
    assert [g.action for g in court] == [
        "vu", "en_ligne", "ecrit", "arret_ecrit", "envoi", "hors_ligne",
    ]  # fmt: skip
    assert court[0].attendre_s == 2  # 21
    assert court[3].attendre_s == 3  # 23 : 3 s au moins
    assert court[4].attendre_s == 0.3  # 25
    assert court[5].attendre_s == 10  # 26
    # 23 : la frappe suit la longueur du message (80 ms par caractère au plus vite)
    phrase = "Bonjour Awa, ta commande de 15 000 F est bien reçue. Tu confirmes la livraison ?"
    assert _frappe(gestes(phrase, None, T0, AleaMin()))[0] == pytest.approx(len(phrase) * 0.08)
    long = "Bonjour Awa, merci pour ta commande. " * 8  # 296 caractères
    ecrit, pauses = _frappe(gestes(long, None, T0, AleaMin()))
    assert ecrit == pytest.approx(len(long) * 0.08) and pauses == 1  # 24 : 1 pause de 1 s
    # 45 s au plus, et 3 pauses de 3 s au pire pour un long message
    au_pire = gestes("x" * 390, T0, T0, AleaMax())
    assert au_pire[0].attendre_s == 10
    assert _frappe(au_pire) == (pytest.approx(45), 9)
    assert [g.action for g in au_pire].count("pause_ecrit") == 3
    assert au_pire[-2].attendre_s == 1.0 and au_pire[-1].attendre_s == 60
    # 24 : les pauses tombent après une fin de phrase ou une virgule
    avant_pause = []
    ecrit_jusqua = 0.0
    for g in gestes(long, None, T0, AleaMin()):
        ecrit_jusqua += g.attendre_s if g.action in ("ecrit", "pause_ecrit", "arret_ecrit") else 0
        if g.action == "pause_ecrit":
            avant_pause.append(round(ecrit_jusqua / 0.08))
    assert all(long[c - 2] in ".," for c in avant_pause)
    # l'indicateur ne reste jamais plus de 12 s sans être relancé
    for suite in (au_pire, gestes(long, None, T0, AleaMax())):
        attente = 0.0
        for g in suite:
            if g.action in ("ecrit", "pause_ecrit", "arret_ecrit"):
                assert g.attendre_s <= 12 + 1
                attente = g.attendre_s
        assert attente >= 0


def test_regle_27_messages_d_affilee() -> None:
    un = [MessageConv("client", T0 - s(20)), MessageConv("agent", T0 - s(7), "reponse", "c1")]
    assert est_affilee(un, T0)
    assert garde_suivi(un, "reponse", "c1", None, False, T0) is None
    deux = [*un, MessageConv("agent", T0 - s(1), "reponse", "c1")]
    assert garde_suivi(deux, "reponse", "c1", None, False, T0) == "regle_27"
    # premier message à un inconnu : un seul
    seul = [MessageConv("agent", T0 - s(7), "premier_contact", "c1")]
    assert garde_suivi(seul, "premier_contact", "c1", None, False, T0) == "regle_37"


# --- 5. Contenu --------------------------------------------------------------------------------


def test_regles_28_a_35_contenu() -> None:
    bon = "Bonjour Awa, ta commande de 12 500 F est bien reçue. Tu confirmes la livraison demain ?"
    assert verifier_texte(bon, client_a_repondu=False) == []
    assert "regle_28_longueur" in verifier_texte("a" * 400, True)
    assert "regle_28_phrases" in verifier_texte("Un. Deux. Trois. Quatre.", True)
    # un humain écrit aussi long qu'il veut : la règle 28 vise le chatbot
    assert verifier_texte("a" * 2000, True, humain=True) == []
    assert verifier_texte("Un. Deux. Trois. Quatre.", True, humain=True) == []
    assert "regle_28_longueur" in verifier_texte("   ", True, humain=True)
    assert verifier_texte(bon, False, envoyes_24h=["bonjour awa,  ta commande de 12 500 F est"
                                                   " bien reçue. Tu confirmes la livraison"
                                                   " demain ?"]) == ["regle_29"]  # fmt: skip
    assert "regle_30" in verifier_texte("Tu confirmes ? Demain ?", True)
    assert "regle_31_avant_reponse" in verifier_texte("Voir kola.ci/produit", False, ["kola.ci"])
    assert verifier_texte("Voir https://www.kola.ci/produit", True, ["kola.ci"]) == []
    assert "regle_31_domaine" in verifier_texte("Voir autre.com", True, ["kola.ci"])
    assert "regle_31_raccourcisseur" in verifier_texte("Voir bit.ly/x", True, ["kola.ci"])
    assert "regle_31_trop_de_liens" in verifier_texte("kola.ci/a et kola.ci/b", True, ["kola.ci"])
    assert verifier_texte("Merci 🙏", True) == []
    assert "regle_33" in verifier_texte("Merci 🙏🙏", True)
    assert "regle_34" in verifier_texte("Livraison GRATUITE demain.", True)
    assert "regle_34" in verifier_texte("C'est urgent.", True)
    assert "regle_35" in verifier_texte("Bonjour. TA COMMANDE EST PRÊTE.", True)
    assert verifier_texte("Bonjour, le colis KOLA arrive.", True) == []
    assert verifier_texte("Prix : 12.500 F, livré à 10h30.", False) == []


# --- 6 et 7. Suivi, relances, stop --------------------------------------------------------------


def test_regles_37_39_jamais_repondu_un_seul_message_aucune_relance() -> None:
    recue = T0 - timedelta(hours=6)
    assert garde_suivi([], "premier_contact", "c1", recue, False, T0) is None
    premier = [MessageConv("agent", T0 - timedelta(hours=5), "premier_contact", "c1")]
    assert garde_suivi(premier, "suivi", "c1", recue, False, T0) == "regle_37"
    assert garde_suivi(premier, "relance", "c1", recue, False, T0) == "regle_39"
    # 41a : un message pour une ancienne commande ne compte pas comme une réponse
    autrefois = [MessageConv("client", T0 - timedelta(days=30)), *premier]
    assert garde_suivi(autrefois, "relance", "c1", recue, False, T0) == "regle_39"


def test_regles_38_41_a_repondu_une_relance_par_silence_deux_par_commande() -> None:
    recue = T0 - timedelta(days=1)
    echange = [
        MessageConv("agent", T0 - timedelta(hours=5), "premier_contact", "c1"),
        MessageConv("client", T0 - timedelta(hours=4)),
        MessageConv("agent", T0 - timedelta(hours=4) + s(20), "reponse", "c1"),
    ]
    # dans l'heure qui suit son message, on lui répond
    assert garde_suivi(echange[:2], "reponse", "c1", recue, False, T0 - timedelta(hours=4)) is None
    # silencieux depuis 4 h : une relance (41)
    assert garde_suivi(echange, "relance", "c1", recue, False, T0) is None
    relance = [*echange, MessageConv("agent", T0 - timedelta(hours=1), "relance", "c1")]
    # rien de plus tant qu'il ne répond pas (38, 41c)
    assert garde_suivi(relance, "relance", "c1", recue, False, T0) == "regle_38"
    assert garde_suivi(relance, "suivi", "c1", recue, False, T0) == "regle_38"
    # 41g : le rappel qu'il a demandé n'est pas une relance
    assert garde_suivi(relance, "report", "c1", recue, False, T0) is None
    # il répond à la 1re relance puis se tait : la 2e est permise…
    repond = [
        *relance,
        MessageConv("client", T0 - timedelta(minutes=50)),
        MessageConv("agent", T0 - timedelta(minutes=49), "reponse", "c1"),
    ]
    plus_tard = T0 + timedelta(hours=2)
    assert garde_suivi(repond, "relance", "c1", recue, False, plus_tard) is None
    # … mais jamais une 3e (41c)
    deux = [
        *repond,
        MessageConv("agent", plus_tard, "relance", "c1"),
        MessageConv("client", plus_tard + timedelta(minutes=10)),
    ]
    fin = plus_tard + timedelta(hours=4)
    assert garde_suivi(deux, "relance", "c1", recue, False, fin) == "regle_41c"


def test_regle_43_rien_apres_la_cloture() -> None:
    h = [
        MessageConv("client", T0 - timedelta(hours=2)),
        MessageConv("agent", T0 - timedelta(hours=1), "cloture", "c1"),
    ]
    assert garde_suivi(h, "suivi", "c1", None, False, T0) == "regle_43"


def test_regle_44_une_excuse_puis_plus_rien() -> None:
    assert garde_suivi([], "excuse", "c1", None, True, T0) is None
    assert garde_suivi([], "relance", "c1", None, True, T0) == "regle_44"
    apres = [MessageConv("agent", T0 - timedelta(hours=1), "excuse", "c1")]
    assert garde_suivi(apres, "excuse", "c1", None, True, T0) == "regle_44"


# --- 8. Surveillance et arrêt automatique ---------------------------------------------------


@pytest.mark.parametrize(
    ("indicateurs", "niveau", "regle"),
    [
        (Indicateurs(nouvelles=10, nouvelles_repondues=4), "normal", None),
        (Indicateurs(nouvelles=10, nouvelles_repondues=3), "ralentir", "regle_46"),
        (Indicateurs(nouvelles=10, nouvelles_repondues=2), "arreter", "regle_46"),
        (Indicateurs(envoyes=20, livres=17), "normal", None),
        (Indicateurs(envoyes=20, livres=16), "ralentir", "regle_47"),
        (Indicateurs(envoyes=20, livres=11), "arreter", "regle_47"),
        (Indicateurs(une_coche=2), "normal", None),
        (Indicateurs(une_coche=3), "ralentir", "regle_48"),
        (Indicateurs(une_coche=5), "arreter", "regle_48"),
        (Indicateurs(stops=1), "normal", None),
        (Indicateurs(stops=2), "ralentir", "regle_49"),
        (Indicateurs(stops=3), "arreter", "regle_49"),
        (Indicateurs(deconnexions=1), "normal", None),
        (Indicateurs(deconnexions=2), "ralentir", "regle_50"),
        (Indicateurs(deconnexions=3), "arreter", "regle_50"),
        # trop peu d'envois pour juger un taux
        (Indicateurs(nouvelles=3, nouvelles_repondues=0), "normal", None),
    ],
)
def test_regles_46_a_50_seuils(indicateurs: Indicateurs, niveau: str, regle: str | None) -> None:
    trouve, regles = evaluer(indicateurs)
    assert trouve == niveau
    assert regles == ([regle] if regle else [])


def test_regle_52_ralentir_divise_volume_et_cadence_par_2_pendant_24_h() -> None:
    ralenti = Restriction("ralentir", "regle_46", T0, T0 + timedelta(hours=24))
    lent = ancien(envois=[Envoi(T0)], restrictions=[ralenti])
    assert quotas(lent, T0).nouvelles_jour == 40 and quotas(lent, T0).nouvelles_heure == 7
    assert prochain_creneau(lent, Demande(ABIDJAN), T0, AleaMin()).a == T0 + s(16)
    # relances en pause pendant 24 h
    relance = prochain_creneau(lent, Demande(ABIDJAN, relance=True), T0, AleaMin())
    assert (relance.a, relance.motif) == (T0 + timedelta(hours=24), "ralentir:regle_46")
    [sanction] = sanctions("ralentir", "regle_46", [], T0)
    assert (sanction.type, sanction.fin) == ("ralentir", T0 + timedelta(hours=24))
    assert sanctions("ralentir", "regle_46", lent.restrictions, T0) == []  # déjà ralenti


def test_regles_53_54_arreter_repos_48_h_puis_reprise_a_50_pourcent_3_jours() -> None:
    repos, reprise = sanctions("arreter", "regle_49", [], T0)
    assert (repos.type, repos.fin) == ("repos", T0 + timedelta(hours=48))
    assert (reprise.type, reprise.debut, reprise.fin) == (
        "reprise", T0 + timedelta(hours=48), T0 + timedelta(days=5),
    )  # fmt: skip
    arrets = [Restriction(r.type, r.motif, r.debut, r.fin) for r in (repos, reprise)]
    n = ancien(restrictions=arrets)
    creneau = prochain_creneau(n, Demande(ABIDJAN), T0, AleaMin())
    assert creneau.a == T0 + timedelta(hours=48)  # rien pendant le repos
    pendant_la_reprise = T0 + timedelta(days=3)
    assert quotas(n, pendant_la_reprise).nouvelles_jour == 40  # 50 % de 80 inconnus


def test_regle_55_deux_arrets_en_7_jours_retrait_puis_chauffe_depuis_le_debut() -> None:
    deja = [Restriction("repos", "regle_49", T0 - timedelta(days=4), T0 - timedelta(days=2))]
    [retrait] = sanctions("arreter", "regle_46", deja, T0)
    assert (retrait.type, retrait.fin, retrait.remise_a_zero) == (
        "retrait", T0 + timedelta(days=7), True,
    )  # fmt: skip
    vieux = [Restriction("repos", "regle_49", T0 - timedelta(days=8), T0 - timedelta(days=6))]
    assert sanctions("arreter", "regle_46", vieux, T0)[0].type == "repos"


def test_arret_sans_fin_bloque_jusqu_a_une_intervention() -> None:
    n = ancien(restrictions=[Restriction("arret", "erreur_401", T0 - s(10), None)])
    creneau = prochain_creneau(n, Demande(ABIDJAN), T0, AleaMin())
    assert creneau.a is None and creneau.motif == "arret:erreur_401"
    levee = ancien(restrictions=[Restriction("arret", "erreur_401", T0 - s(10), None, T0)])
    assert prochain_creneau(levee, Demande(ABIDJAN), T0, AleaMin()).a == T0


def test_sans_nouveaux_bloque_les_nouveaux_clients_pas_les_reponses() -> None:
    fin = T0 + timedelta(hours=5)
    n = ancien(restrictions=[Restriction("sans_nouveaux", "erreur_463", T0, fin)])
    assert prochain_creneau(n, Demande(ABIDJAN, nouvelle=True), T0, AleaMin()).a == fin
    assert prochain_creneau(n, Demande(ABIDJAN, message_client_le=T0), T0, AleaMin()).a == T0 + s(3)


# --- 20 envois prévus d'affilée : la cadence est respectée -------------------------------------


def test_vingt_envois_prevus_respectent_la_cadence() -> None:
    alea = random.Random(9)
    n = ancien()
    prevus: list[datetime] = []
    depart = T0.replace(hour=19)  # il reste 2 h avant 21 h : la suite passe au lendemain
    for _ in range(20):
        creneau = prochain_creneau(n, Demande(DOUALA, nouvelle=True, inconnu=True), depart, alea)
        assert creneau.a is not None
        prevus.append(creneau.a)
        n = Numero(
            chauffe_depuis=n.chauffe_depuis, palier=n.palier,
            envois=[*n.envois, Envoi(creneau.a, nouvelle=True)],
        )  # fmt: skip
    for avant, apres in zip(prevus, prevus[1:], strict=False):
        assert apres - avant >= s(45 * 2.0)  # 11 et 8 : 90 s au moins entre deux inconnus
    for a in prevus:
        assert 8 <= a.astimezone(DOUALA).hour < 21  # 16
    assert len(set(prevus)) == 20
