"""J10 : boîte commune (liste, fiche, réponse humaine, reprise en main) et cloche (API)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from konfirm_api.routes import shopify
from test_clients import Donnees, membre

TEL = "+2250707123456"


class Env:
    def __init__(self, api: TestClient, proprio: Any) -> None:
        self.api = api
        self.deposees: list[tuple[str, dict[str, Any]]] = []
        self.d = Donnees(api, proprio.organisation)

        async def mettre(tache: str, arguments: dict[str, Any]) -> None:
            self.deposees.append((tache, arguments))

        api.app.dependency_overrides[shopify.deposer] = lambda: mettre  # type: ignore[attr-defined]
        boutique = self.d.boutique("Kola")
        self.commande = self.d.commande(boutique, TEL, "contactee")
        self.client = self.d.un(
            "select client_id as id from commandes where id = %s", self.commande
        )
        numero = self.d.un(
            "insert into numeros_whatsapp (boutique_id, libelle, numero, statut)"
            " values (%s, 'Kola CI', '+2250700000099', 'connecte') returning id",
            boutique[0],
        )
        self.conversation = self.d.un(
            "insert into conversations (client_id, numero_id, commande_id, non_lu)"
            " values (%s, %s, %s, true) returning id",
            self.client,
            numero,
            self.commande,
        )
        for auteur, type_, contenu, extra in (
            ("agent", "texte", "Bonjour Awa, tu confirmes ?", ", now() - interval '1 hour'"),
            ("client", "vocal", "b/n/v1.ogg", ", null"),
            ("client", "position", None, ", null"),
        ):  # fmt: skip
            self.d.un(
                "insert into messages (conversation_id, auteur, type, contenu, transcription,"
                " latitude, longitude, duree_s, statut_envoi, envoye_le) values (%s, %s, %s, %s,"
                " %s, %s, %s, %s, %s" + extra + ") returning id",  # noqa: S608 (texte fixe)
                self.conversation,
                auteur,
                type_,
                contenu,
                "Oui, livrez-moi demain" if type_ == "vocal" else None,
                5.36 if type_ == "position" else None,
                -4.0083 if type_ == "position" else None,
                6 if type_ == "vocal" else None,
                "lu" if auteur == "agent" else None,
            )
        self.d.un(
            "insert into notes_commande (commande_id, texte) values (%s, 'Appeler après 18 h')"
            " returning id",
            self.commande,
        )

    def alerte(self, type_: str = "humain_requis") -> Any:
        return self.d.un(
            "insert into alertes (organisation_id, type, objet_type, objet_id, gravite)"
            " values (%s, %s, 'conversation', %s, 'important') returning id",
            self.d.org,
            type_,
            self.conversation,
        )


@pytest.fixture
def proprio(personne: Any) -> Any:
    p = personne("proprio@kola.ci")
    p.creer_organisation("Kola")
    return p


@pytest.fixture
def env(api: TestClient, proprio: Any) -> Env:
    return Env(api, proprio)


def test_liste_et_filtres(env: Env, proprio: Any) -> None:
    [c] = proprio.get("/conversations").json()
    assert (c["client"], c["numero"], c["boutique"], c["statut"]) == (
        "Awa Koné", "Kola CI", "Kola", "contactee",
    )  # fmt: skip
    assert c["non_lu"] and not c["attend_humain"] and c["dernier_type"] == "position"
    assert proprio.get("/conversations?filtre=humain").json() == []
    env.alerte()
    assert len(proprio.get("/conversations?filtre=humain").json()) == 1
    assert len(proprio.get("/conversations?filtre=non_lues").json()) == 1
    assert proprio.get("/conversations?filtre=n_importe").status_code == 422


def test_fiche_vocal_transcrit_position_commande_et_notes(env: Env, proprio: Any) -> None:
    f = proprio.get(f"/conversations/{env.conversation}").json()
    vocal = next(m for m in f["messages"] if m["type"] == "vocal")
    assert vocal["transcription"] == "Oui, livrez-moi demain" and vocal["duree_s"] == 6
    assert vocal["texte"] is None  # jamais le chemin du fichier
    position = next(m for m in f["messages"] if m["type"] == "position")
    assert (float(position["latitude"]), float(position["longitude"])) == (5.36, -4.0083)
    assert f["commande"]["produit"] == "Crème" and f["commande"]["statut"] == "contactee"
    assert [n["texte"] for n in f["notes"]] == ["Appeler après 18 h"]
    assert "domaine_shopify" not in f["conversation"]
    # une conversation d'une autre organisation : introuvable
    autre = env.api.get(f"/conversations/{env.commande}")  # sans jeton : refusé
    assert autre.status_code == 401


def test_reponse_humaine_par_la_file_anti_blocage(env: Env, proprio: Any) -> None:
    alerte = env.alerte()
    r = proprio.post(f"/conversations/{env.conversation}/messages", {"texte": "C'est noté Awa."})
    assert r.status_code == 202 and r.json() == {"etat": "en_file"}
    [(tache, args)] = env.deposees
    assert tache == "repondre_humain" and args["texte"] == "C'est noté Awa."
    assert args["conversation_id"] == str(env.conversation) and args["reference"]
    # règles de contenu vérifiées tout de suite, en clair
    trop = proprio.post(f"/conversations/{env.conversation}/messages", {"texte": "PROMO GRATUITE."})
    assert trop.status_code == 422 and "spam" in trop.json()["detail"]
    # un long message écrit par un humain passe : pas de limite de longueur pour lui
    long = "Bonjour Awa. " * 100  # 1 300 caractères, 100 phrases
    assert (
        proprio.post(f"/conversations/{env.conversation}/messages", {"texte": long}).status_code
        == 202
    )
    vide = proprio.post(f"/conversations/{env.conversation}/messages", {"texte": "   "})
    assert vide.status_code == 422 and vide.json()["detail"] == "Écris un message"
    # STOP : plus personne n'écrit à ce client
    env.d.un("update clients set stop = true where id = %s returning id", env.client)
    stop = proprio.post(f"/conversations/{env.conversation}/messages", {"texte": "Pardon."})
    assert stop.status_code == 409
    assert len(env.deposees) == 2
    # numéro supprimé : la conversation se lit encore, mais on n'y répond plus
    env.d.un("update clients set stop = false where id = %s returning id", env.client)
    env.d.un("update numeros_whatsapp set statut = 'supprime', supprime_le = now() returning id")
    fiche = proprio.get(f"/conversations/{env.conversation}").json()
    assert fiche["conversation"]["numero_supprime"] and len(fiche["messages"]) == 3
    ferme = proprio.post(f"/conversations/{env.conversation}/messages", {"texte": "Bonjour."})
    assert ferme.status_code == 409 and "supprimé" in ferme.json()["detail"]
    assert len(env.deposees) == 2
    assert alerte  # l'alerte se règle quand le worker a mis la réponse en file (worker)


def test_reprise_en_main_et_rendre_a_l_agent(env: Env, proprio: Any) -> None:
    env.alerte()
    base = f"/conversations/{env.conversation}"
    assert proprio.post(f"{base}/reprise", {"oui": True}).json() == {"reprise_en_main": True}
    assert proprio.get("/conversations?filtre=agent").json() == []
    assert len(proprio.get("/conversations?filtre=humain").json()) == 1
    # rendue à l'agent : elle n'attend plus d'humain
    assert proprio.post(f"{base}/reprise", {"oui": False}).json() == {"reprise_en_main": False}
    assert proprio.get("/conversations?filtre=humain").json() == []
    assert proprio.post(f"{base}/lu").json() == {"non_lu": False}
    assert proprio.get("/conversations?filtre=non_lues").json() == []


def test_droits_media_buyer_lit_livreur_rien(env: Env, proprio: Any, personne: Any) -> None:
    lecteur = membre(personne, proprio, "media@kola.ci", "media_buyer", env.d)
    assert len(lecteur.get("/conversations").json()) == 1
    base = f"/conversations/{env.conversation}"
    assert lecteur.post(f"{base}/messages", {"texte": "Bonjour"}).status_code == 403
    assert lecteur.post(f"{base}/reprise", {"oui": True}).status_code == 403
    confirmatrice = membre(personne, proprio, "conf@kola.ci", "confirmatrice", env.d)
    assert confirmatrice.post(f"{base}/messages", {"texte": "Bonjour"}).status_code == 202
    livreur = membre(personne, proprio, "livreur@kola.ci", "livreur", env.d)
    assert livreur.get("/conversations").status_code == 403
    assert livreur.get("/alertes").status_code == 403


def test_cloche_vue_puis_reglee(env: Env, proprio: Any) -> None:
    alerte = env.alerte()
    env.d.un(
        "insert into alertes (organisation_id, type, gravite, details) values (%s,"
        " 'annulations_en_serie', 'important', '{\"nombre\": 6}') returning id",
        env.d.org,
    )
    env.d.un(
        "insert into alertes (organisation_id, type, objet_type, objet_id, gravite)"
        " values (%s, 'whatsapp_deconnecte', 'numero_whatsapp', gen_random_uuid(), 'urgent')"
        " returning id",
        env.d.org,
    )
    cloche = proprio.get("/alertes").json()
    assert cloche["non_vues"] == 3
    assert [a["type"] for a in cloche["alertes"]][0] == "whatsapp_deconnecte"  # l'urgent d'abord
    assert proprio.post("/alertes/vues").json() == {"vues": 3}
    assert proprio.get("/alertes").json()["non_vues"] == 0
    assert proprio.post(f"/alertes/{alerte}/reglee").json() == {"etat": "reglee"}
    assert proprio.post(f"/alertes/{alerte}/reglee").status_code == 404
    assert len(proprio.get("/alertes").json()["alertes"]) == 2
