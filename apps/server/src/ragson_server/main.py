from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.status import HTTP_503_SERVICE_UNAVAILABLE

from ragson_sdk.core.errors import ManagedClientOperationError
from ragson_server.api.auth.dependencies import require_admin
from ragson_server.api.auth.router import router as auth_router
from ragson_server.api.benchmarks.router import router as benchmarks_router
from ragson_server.api.evaluators.judge_router import router as judge_prompts_router
from ragson_server.api.evaluators.router import router as evaluators_router
from ragson_server.api.experiments.router import router as experiments_router
from ragson_server.api.health import health_router
from ragson_server.api.infrastructure.router import router as infrastructure_router
from ragson_server.api.knowledge_bases.entity_graph_router import router as entity_graph_router
from ragson_server.api.knowledge_bases.router import router as knowledge_base_router
from ragson_server.api.knowledge_bases.upload_limits import DraftUploadSizeLimitMiddleware
from ragson_server.api.mcp.router import router as mcp_router
from ragson_server.api.prompts.router import router as prompts_router
from ragson_server.api.providers.chatgpt_sign_in_router import callback_router, sign_in_router
from ragson_server.api.providers.router import router as providers_router
from ragson_server.api.rag.router import router as rag_router
from ragson_server.api.testsets.router import router as testsets_router
from ragson_server.application.infrastructure.errors import InfrastructureUnavailableError
from ragson_server.composition import get_settings, lifespan
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

API_DOCS_PATH = "/docs"
API_REDOC_PATH = "/redoc"
OPENAPI_SCHEMA_PATH = "/openapi.json"
CONSOLE_ROUTERS = (
    knowledge_base_router,
    entity_graph_router,
    benchmarks_router,
    testsets_router,
    rag_router,
    experiments_router,
    providers_router,
    sign_in_router,
    infrastructure_router,
    prompts_router,
    # Before the evaluators, whose /evaluators/{evaluator_id} also matches /evaluators/judge.
    judge_prompts_router,
    evaluators_router,
    mcp_router,
)


def create_app() -> FastAPI:
    serves_api_docs = get_settings().environment == "development"
    app = FastAPI(
        title="rag-backend",
        lifespan=lifespan,
        docs_url=API_DOCS_PATH if serves_api_docs else None,
        redoc_url=API_REDOC_PATH if serves_api_docs else None,
        openapi_url=OPENAPI_SCHEMA_PATH if serves_api_docs else None,
    )
    app.add_middleware(DraftUploadSizeLimitMiddleware)
    signed_in_only = [Depends(require_admin)]
    for console_router in CONSOLE_ROUTERS:
        app.include_router(console_router, dependencies=signed_in_only)
    app.include_router(auth_router)
    app.include_router(health_router)
    # OpenAI sends the browser to 127.0.0.1, where a session of localhost does not go.
    app.include_router(callback_router)
    # Store clients connect while FastAPI resolves dependencies, before any route body can map
    # the failure, and a connected store can go away under any route, so both map globally.
    app.add_exception_handler(InfrastructureUnavailableError, infrastructure_unavailable_response)
    app.add_exception_handler(ManagedClientOperationError, store_operation_failed_response)
    return app


async def infrastructure_unavailable_response(_request: Request, error: Exception) -> JSONResponse:
    return JSONResponse(status_code=HTTP_503_SERVICE_UNAVAILABLE, content={"detail": str(error)})


async def store_operation_failed_response(_request: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, ManagedClientOperationError):
        raise error
    logger.warning(
        "store_operation_failed", client=error.client, operation=error.operation, cause=error.cause
    )
    return JSONResponse(
        status_code=HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": f"{error.client} {error.operation} failed: the store is unavailable"},
    )


app = create_app()
