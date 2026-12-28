# Contexte de construction : la racine du dépôt.
FROM python:3.12-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.11.7 /uv /usr/local/bin/uv
ENV UV_PROJECT_ENVIRONMENT=/opt/venv UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml apps/api/
COPY apps/workers/pyproject.toml apps/workers/
COPY packages/chiffres/pyproject.toml packages/chiffres/
COPY packages/db/pyproject.toml packages/db/
COPY packages/integrations/pyproject.toml packages/integrations/
RUN uv sync --frozen --no-dev --no-install-workspace --package konfirm-workers

FROM base AS dev
COPY apps apps
COPY packages packages
RUN uv sync --frozen --package konfirm-workers
# Lanceur maison : il relance le worker si la base devient injoignable (voir lancer.py).
CMD ["watchfiles", "--filter", "python", "python -m konfirm_workers.lancer", "apps", "packages"]

FROM base AS construction
COPY apps apps
COPY packages packages
RUN uv sync --frozen --no-dev --no-editable --package konfirm-workers

FROM python:3.12-slim AS prod
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 ENVIRONNEMENT=production
RUN useradd --system --no-create-home konfirm
COPY --from=construction /opt/venv /opt/venv
USER konfirm
CMD ["python", "-m", "konfirm_workers.lancer"]
