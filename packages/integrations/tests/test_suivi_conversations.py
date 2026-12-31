"""J10 : STOP et « pas commandé » reconnus, textes de relance variés et sûrs, transcription."""

import asyncio
import json

import httpx
import pytest
from konfirm_integrations.transcription import EchecTranscription, Transcripteur
from konfirm_integrations.whatsapp.anti_blocage import verifier_texte
from konfirm_integrations.whatsapp.intentions import intention_evidente
from konfirm_integrations.whatsapp.modeles import MODELES_PAR_DEFAUT, candidats, rendre


@pytest.mark.parametrize(
    "texte",
    ["STOP", "stop.", "Stop svp", "Arrêtez de m'écrire", "ne m'écrivez plus",
     "Laissez-moi tranquille", "je veux me désabonner", "Je ne veux plus recevoir vos messages"],
)  # fmt: skip
def test_stop_reconnu(texte: str) -> None:
    assert intention_evidente(texte) == "stop"


@pytest.mark.parametrize(
    "texte",
    ["Je n'ai pas commandé", "j'ai rien commandé moi", "Je n’ai jamais commandé ça",
     "C'est pas moi qui ai commandé", "Je ne connais pas cette boutique"],
)  # fmt: skip
def test_pas_commande_reconnu(texte: str) -> None:
    assert intention_evidente(texte) == "pas_commande"


@pytest.mark.parametrize(
    "texte",
    [None, "", "Oui je confirme", "Livrez-moi demain", "Je suis à Cocody, arrêt de bus",
     "Je ne peux pas aujourd'hui", "C'est combien la livraison ?"],
)  # fmt: skip
def test_message_ordinaire_rien_de_coupe(texte: str | None) -> None:
    assert intention_evidente(texte) is None


def test_textes_par_defaut_respectent_le_pdf() -> None:
    champs = {"prenom": "Awa", "produit": "Crème éclat", "montant": "15 000", "numero": "1042"}
    for usage, modeles in MODELES_PAR_DEFAUT.items():
        for modele in modeles:
            texte = rendre(modele, champs)
            # pas de lien (le client n'a peut-être pas répondu), règles 28 à 35
            assert verifier_texte(texte, client_a_repondu=False) == [], (usage, texte)
            assert "{" not in texte
    # sans prénom ni montant : rien qui traîne
    sans = rendre(MODELES_PAR_DEFAUT["rappel"][1], {"produit": "Crème"})
    assert "  " not in sans and " de F" not in sans and sans.startswith("Bonjour,")


def test_variantes_differentes_d_un_client_a_l_autre() -> None:
    awa = candidats("relance", [], {"prenom": "Awa", "produit": "Crème"})
    koffi = candidats("relance", [], {"prenom": "Koffi", "produit": "Crème"})
    assert len(set(awa)) == len(awa) >= 6
    assert "Awa" in awa[0] and "Koffi" in koffi[0]  # le prénom d'abord : textes différents
    assert all("Awa" not in x for x in set(awa) & set(koffi))
    # les variantes de l'organisation passent avant celles par défaut
    propres = candidats("relance", ["{salut}, on t'attend pour {produit}."], {"produit": "Crème"})
    assert all(t.endswith("on t'attend pour Crème.") for t in propres)


def test_transcription_au_format_openai() -> None:
    recus: list[httpx.Request] = []

    def fournisseur(r: httpx.Request) -> httpx.Response:
        recus.append(r)
        return httpx.Response(200, json={"text": " Je confirme pour demain ", "duration": 4.6})

    async def deroule() -> tuple[str, int]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(fournisseur)) as http:
            url = "https://api.exemple/v1/audio/transcriptions"
            t = Transcripteur(http, url, "cle", "whisper", "openai")
            r = await t.transcrire(b"OggS", "audio/ogg", "m1.ogg")
            return r.texte, r.duree_s

    assert asyncio.run(deroule()) == ("Je confirme pour demain", 5)
    assert recus[0].headers["authorization"] == "Bearer cle"
    corps = recus[0].content
    assert b'name="model"' in corps and b"whisper" in corps and b'name="language"' in corps


def test_transcription_elevenlabs_par_defaut() -> None:
    recus: list[httpx.Request] = []

    def elevenlabs(r: httpx.Request) -> httpx.Response:
        recus.append(r)
        mots = [{"text": "Je", "start": 0.1, "end": 0.3}, {"text": "confirme", "start": 0.4,
                 "end": 3.6}]  # fmt: skip
        corps = {"language_code": "fr", "text": "Je confirme", "words": mots}
        return httpx.Response(200, json=corps)

    async def deroule() -> tuple[str, int]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(elevenlabs)) as http:
            r = await Transcripteur.regle(http, "cle-11").transcrire(b"OggS", "audio/ogg", "v.ogg")
            return r.texte, r.duree_s

    assert asyncio.run(deroule()) == ("Je confirme", 4)  # durée : fin du dernier mot
    requete = recus[0]
    assert str(requete.url) == "https://api.elevenlabs.io/v1/speech-to-text"
    assert requete.headers["xi-api-key"] == "cle-11" and "authorization" not in requete.headers
    corps = requete.content
    assert b'name="model_id"' in corps and b"scribe_v2" in corps
    assert b'name="language_code"' in corps and b'filename="v.ogg"' in corps


def test_transcription_refusee_sans_cle_dans_le_message() -> None:
    def refuse(r: httpx.Request) -> httpx.Response:
        return httpx.Response(401, text=json.dumps({"error": "bad key"}))

    async def deroule() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(refuse)) as http:
            await Transcripteur(http, "https://x/v1", "cle-secrete", "m").transcrire(b"", "a", "n")

    with pytest.raises(EchecTranscription) as erreur:
        asyncio.run(deroule())
    assert "cle-secrete" not in str(erreur.value)
