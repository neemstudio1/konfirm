from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from konfirm_api import routes_publiques
from konfirm_api.config import lire_config
from konfirm_api.routes import comptes, configuration
from konfirm_api.securite import creer_pool, utilisateur_courant
from konfirm_api.surveillance import demarrer_sentry
from konfirm_api.version import VERSION


def cycle_de_vie(url_bd: str | None) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    @asynccontextmanager
    async def cycle(app: FastAPI) -> AsyncIterator[None]:
        if url_bd is None:
            app.state.pool = None
            yield
            return
        pool = creer_pool(url_bd)
        await pool.open(wait=False)
        app.state.pool = pool
        try:
            yield
        finally:
            await pool.close()

    return cycle


def creer_app(url_bd: str | None) -> FastAPI:
    config = lire_config()
    en_local = config.environnement == "local"
    app = FastAPI(
        title="Konfirm",
        version=VERSION,
        docs_url="/docs" if en_local else None,
        redoc_url=None,
        openapi_url="/openapi.json" if en_local else None,
        lifespan=cycle_de_vie(url_bd),
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[config.url_web],
        allow_methods=["GET", "POST", "PATCH", "PUT"],
        allow_headers=["Authorization", "Content-Type", "X-Organisation"],
    )
    # Protégé par défaut : tout ce qui passe par ce routeur exige un jeton Supabase valide.
    protege = APIRouter(dependencies=[Depends(utilisateur_courant)])
    protege.include_router(comptes.routeur)
    protege.include_router(configuration.routeur, prefix="/config")

    app.include_router(routes_publiques.routeur)
    app.include_router(protege)
    return app


_config = lire_config()
demarrer_sentry("api", _config)
app = creer_app(
    _config.database_url.get_secret_value() if _config.database_url is not None else None
)
