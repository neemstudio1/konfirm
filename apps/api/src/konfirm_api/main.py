from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from konfirm_api import routes_publiques
from konfirm_api.config import lire_config
from konfirm_api.file import creer_file
from konfirm_api.routes import (
    clients,
    commandes,
    comptes,
    configuration,
    conversations,
    shopify,
    suivi,
    whatsapp,
)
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
        # File de tâches : l'API y dépose les webhooks reçus, le worker les traite.
        file = creer_file(url_bd, max_connexions=2)
        app.state.file = file
        try:
            async with file.open_async():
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
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Organisation"],
    )
    # Protégé par défaut : tout ce qui passe par ce routeur exige un jeton Supabase valide.
    protege = APIRouter(dependencies=[Depends(utilisateur_courant)])
    protege.include_router(comptes.routeur)
    protege.include_router(configuration.routeur, prefix="/config")
    protege.include_router(shopify.routeur)
    protege.include_router(commandes.routeur)  # avant suivi : /commandes/recentes
    protege.include_router(suivi.routeur)
    protege.include_router(clients.routeur)
    protege.include_router(whatsapp.routeur)
    protege.include_router(conversations.routeur)

    app.include_router(routes_publiques.routeur)
    app.include_router(protege)
    return app


_config = lire_config()
demarrer_sentry("api", _config)
app = creer_app(
    _config.database_url.get_secret_value() if _config.database_url is not None else None
)
