#!/usr/bin/env bash
# Lance tous les contrôles sur une copie du dépôt (monté en lecture seule dans /depot).
#   sans argument : les fichiers tels qu'ils sont sur le disque
#   --index       : exactement ce qui va être enregistré dans Git (utilisé par le crochet)
set -euo pipefail

SOURCE=$(mktemp -d)
cd /depot
if [[ ${1:-} == --index ]]; then
  git checkout-index --all --prefix="$SOURCE/"
else
  git ls-files -z --cached --others --exclude-standard \
    | tar --null --files-from=- --ignore-failed-read --create 2>/dev/null | tar --extract -C "$SOURCE"
fi

for verrou in uv.lock apps/web/package-lock.json; do
  if ! cmp -s "$SOURCE/$verrou" "/travail/$verrou"; then
    echo "Les dépendances ont changé : relance avec docker compose run --rm --build verif"
    exit 1
  fi
done
cp -r "$SOURCE"/{apps,packages,pyproject.toml,conftest.py} /travail/

fichiers_env() {
  local trouves
  trouves=$(find "$SOURCE" -name '.env*' ! -name '.env.exemple')
  [[ -z $trouves ]] || { echo "Fichier .env dans Git : ${trouves//$SOURCE\//}"; return 1; }
}

JOURNAUX=$(mktemp -d)
declare -A TACHES
lancer() { # nom, dossier, commande…
  local nom=$1 dossier=$2
  shift 2
  (cd "$dossier" && "$@") >"$JOURNAUX/$nom" 2>&1 &
  TACHES[$nom]=$!
}

lancer gitleaks "$SOURCE" gitleaks dir . --config .gitleaks.toml --redact --no-banner --no-color --verbose
lancer fichiers-env "$SOURCE" fichiers_env
lancer ruff /travail ruff check --no-cache
lancer ruff-format /travail ruff format --check --no-cache
lancer mypy /travail mypy --cache-dir=/dev/null
lancer pytest /travail pytest -p no:cacheprovider
lancer eslint /travail/apps/web eslint .
lancer prettier /travail/apps/web prettier --check .
lancer tsc /travail/apps/web tsc --noEmit
lancer vitest /travail/apps/web vitest run

rouge=0
for nom in gitleaks fichiers-env ruff ruff-format mypy pytest eslint prettier tsc vitest; do
  if wait "${TACHES[$nom]}"; then
    echo "  ok     $nom"
  else
    rouge=1
    echo "  ROUGE  $nom"
    sed 's/^/         /' "$JOURNAUX/$nom"
  fi
done
((rouge == 0)) && echo "Tout est vert." || echo "Au moins un contrôle est rouge."
exit $rouge
