import time
import uuid

import pytest
from faux_shopify import CLE, SECRET, signer_corps, signer_requete
from konfirm_integrations.chiffrement import CleInvalide, Coffre, JetonIllisible
from konfirm_integrations.shopify.securite import (
    Refus,
    domaine_valide,
    lire_state,
    normaliser_domaine,
    signer_state,
    verifier_hmac_requete,
    verifier_hmac_webhook,
)

ORG, UTILISATEUR = uuid.uuid4(), uuid.uuid4()


def test_domaine_doit_finir_par_myshopify() -> None:
    assert domaine_valide("ma-boutique.myshopify.com")
    for faux in (
        "ma-boutique.com",
        "-x.myshopify.com",
        "a.myshopify.com.pirate.io",
        "",
        "a b.myshopify.com",
    ):
        assert not domaine_valide(faux), faux
    assert (
        normaliser_domaine(" https://Ma-Boutique.myshopify.com/admin ")
        == "ma-boutique.myshopify.com"
    )
    with pytest.raises(Refus):
        normaliser_domaine("ma-boutique.com")


def test_hmac_du_retour_oauth() -> None:
    parametres = signer_requete(
        {"code": "c", "shop": "a.myshopify.com", "state": "s", "timestamp": "1"}
    )
    verifier_hmac_requete(parametres, SECRET)
    with pytest.raises(Refus):
        verifier_hmac_requete({**parametres, "shop": "b.myshopify.com"}, SECRET)
    with pytest.raises(Refus):
        verifier_hmac_requete(parametres, "autre-secret")
    sans = dict(parametres)
    del sans["hmac"]
    with pytest.raises(Refus):
        verifier_hmac_requete(sans, SECRET)


def test_hmac_du_webhook() -> None:
    corps = b'{"id": 1}'
    verifier_hmac_webhook(corps, signer_corps(corps), SECRET)
    with pytest.raises(Refus):
        verifier_hmac_webhook(b'{"id": 2}', signer_corps(corps), SECRET)
    with pytest.raises(Refus):
        verifier_hmac_webhook(corps, None, SECRET)


def test_state_signe_et_qui_expire() -> None:
    coffre = Coffre(CLE)
    state = signer_state(coffre, ORG, UTILISATEUR, "a.myshopify.com")
    lu = lire_state(coffre, state)
    assert (lu.organisation_id, lu.utilisateur_id, lu.domaine) == (
        ORG,
        UTILISATEUR,
        "a.myshopify.com",
    )
    # deux states ne se ressemblent jamais (nombre aléatoire)
    assert signer_state(coffre, ORG, UTILISATEUR, "a.myshopify.com") != state
    with pytest.raises(Refus):
        lire_state(coffre, state, maintenant=time.time() + 601)
    contenu, signature = state.split(".")
    with pytest.raises(Refus):
        lire_state(coffre, contenu[:-2] + "AA." + signature)
    with pytest.raises(Refus):
        lire_state(Coffre("A" * 43 + "="), state)  # signé par une autre clé
    for faux in (None, "", "abc", "a.b.c"):
        with pytest.raises(Refus):
            lire_state(coffre, faux)


def test_chiffrement_des_jetons() -> None:
    coffre = Coffre(CLE)
    chiffre = coffre.chiffrer("shpat_secret")
    assert "shpat_secret" not in chiffre
    assert coffre.dechiffrer(chiffre) == "shpat_secret"
    with pytest.raises(JetonIllisible):
        Coffre("A" * 43 + "=").dechiffrer(chiffre)
    with pytest.raises(CleInvalide) as erreur:
        Coffre("trop-courte")
    assert "trop-courte" not in str(erreur.value)
