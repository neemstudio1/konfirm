# Konfirm

Il faut seulement Docker et Git. `make` est facultatif : chaque commande est donnée en entier.

## Première fois
1. `git config core.hooksPath .githooks` (active le contrôle avant chaque enregistrement)
2. Copier `.env.exemple` sous le nom `.env` et le remplir
3. `docker compose run --rm api migrer`

## Tous les jours
| Besoin | Commande | Raccourci |
|---|---|---|
| Démarrer | `docker compose up --build` | `make demarrer` |
| Lancer tous les contrôles | `docker compose run --rm --build verif` | `make verifier` |
| Appliquer les migrations | `docker compose run --rm api migrer` | `make migrer` |
| Tester Brevo | `docker compose run --rm api email-test toi@exemple.com` | |
| Adresse publique temporaire | `docker compose --profile tunnel up` | |
| Adresse publique fixe | ton ngrok : `ngrok http 8000 --url=ton-domaine` | |
| Changer l'adresse publique | mettre la nouvelle dans `URL_PUBLIQUE_API` du `.env`, puis `docker compose up -d` | |
| Construire les images de production | voir `Makefile` | `make images` |

- Interface : http://localhost:8080 (port réglable avec `PORT_WEB`)
- API : http://localhost:8000/sante, documentation sur `/docs` en local
- Après un changement de dépendance ou de configuration : relancer avec `--build`.

Ne jamais utiliser `git commit --no-verify`. Les règles du projet sont dans [CLAUDE.md](CLAUDE.md).
