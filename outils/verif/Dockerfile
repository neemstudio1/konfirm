FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/* \
 && git config --system --add safe.directory '*'
COPY --from=ghcr.io/astral-sh/uv:0.11.7 /uv /usr/local/bin/uv
COPY --from=zricethezav/gitleaks:v8.30.0 /usr/bin/gitleaks /usr/local/bin/gitleaks
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
ENV UV_PROJECT_ENVIRONMENT=/opt/venv UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
ENV PATH=/travail/apps/web/node_modules/.bin:/opt/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1

WORKDIR /travail
COPY apps/web/package.json apps/web/package-lock.json apps/web/
RUN cd apps/web && npm ci --no-audit --no-fund
COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml apps/api/
COPY apps/workers/pyproject.toml apps/workers/
COPY packages/chiffres/pyproject.toml packages/chiffres/
COPY packages/db/pyproject.toml packages/db/
COPY packages/integrations/pyproject.toml packages/integrations/
RUN uv sync --frozen --no-install-workspace
# Squelettes vides : les paquets sont liés à /travail, rempli au moment de la vérification.
RUN for p in apps/api/src/konfirm_api apps/workers/src/konfirm_workers \
             packages/chiffres/src/konfirm_chiffres packages/db/src/konfirm_db \
             packages/integrations/src/konfirm_integrations; do \
      mkdir -p $p && touch $p/__init__.py; done \
 && uv sync --frozen --all-packages
COPY outils/verif/verifier.sh /usr/local/bin/verifier
CMD ["bash", "/usr/local/bin/verifier"]
