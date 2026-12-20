from importlib.metadata import version

from fastapi import FastAPI

from konfirm_api.config import lire_config
from konfirm_api.surveillance import demarrer_sentry

VERSION = version("konfirm-api")

config = lire_config()
demarrer_sentry("api", config)

en_local = config.environnement == "local"
app = FastAPI(
    title="Konfirm",
    version=VERSION,
    docs_url="/docs" if en_local else None,
    redoc_url=None,
    openapi_url="/openapi.json" if en_local else None,
)


@app.get("/sante")
async def sante() -> dict[str, str]:
    return {"statut": "ok", "version": VERSION}
