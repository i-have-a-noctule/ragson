from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.responses import PlainTextResponse, RedirectResponse
from pydantic import SecretStr

from ragson_server.api.auth.origin import ORIGIN_HEADER
from ragson_server.api.providers.dependencies import provider_errors_to_http
from ragson_server.api.providers.schemas import ChatGPTSignInRequest, ChatGPTSignInStart
from ragson_server.application.chatgpt_plan.errors import UnknownSignInError
from ragson_server.application.chatgpt_plan.schemas import SignInCallback, SignInOutcome
from ragson_server.application.chatgpt_plan.sign_in import ChatGPTSignIn
from ragson_server.application.providers.connection_testing import run_and_store_connection_test
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.composition import (
    get_chatgpt_sign_in,
    get_provider_connection_service,
    get_provider_factory,
    get_settings,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import ProviderType
from ragson_server.logging_config import CHATGPT_CALLBACK_PATH

SIGN_IN_PATH = "/providers/chatgpt-plan/sign-in"
LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1"})
NOT_ON_THIS_MACHINE_DETAIL = (
    "OpenAI returns a ChatGPT sign-in only to this machine. "
    "Open Ragson at a localhost address, then sign in again."
)
# The address of the return holds a one-time code.
PRIVATE_HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}

sign_in_router = APIRouter(tags=["providers"])
callback_router = APIRouter(tags=["providers"])


def _local_console_origin(request: Request, settings: Settings) -> str:
    origin = request.headers.get(ORIGIN_HEADER, "")
    if origin not in settings.trusted_origins or urlsplit(origin).hostname not in LOOPBACK_HOSTS:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NOT_ON_THIS_MACHINE_DETAIL)
    return origin


def _console_address(outcome: SignInOutcome) -> str:
    parameters: dict[str, str] = {}
    if outcome.is_new_connection:
        path = "/providers/connections/new"
        parameters["providerType"] = ProviderType.CHATGPT_PLAN.value
        if outcome.connection_id is not None:
            parameters["connectionId"] = outcome.connection_id
    else:
        path = f"/providers/connections/{outcome.connection_id}"
    if outcome.failure is not None:
        parameters["signInError"] = outcome.failure
    query = f"?{urlencode(parameters)}" if parameters else ""
    return f"{outcome.console_origin}{path}{query}"


@sign_in_router.post(SIGN_IN_PATH, response_model=ChatGPTSignInStart)
async def start_chatgpt_sign_in(
    body: ChatGPTSignInRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    sign_in: ChatGPTSignIn = Depends(get_chatgpt_sign_in),
) -> ChatGPTSignInStart:
    console_origin = _local_console_origin(request, settings)
    with provider_errors_to_http():
        authorize_url = await sign_in.start(
            console_origin=console_origin, connection_id=body.connection_id
        )
    return ChatGPTSignInStart(authorize_url=authorize_url)


@callback_router.get(CHATGPT_CALLBACK_PATH, response_class=RedirectResponse)
async def finish_chatgpt_sign_in(
    background_tasks: BackgroundTasks,
    state: str = "",
    code: SecretStr | None = None,
    client_id: str | None = None,
    iss: str | None = None,
    error: str | None = None,
    sign_in: ChatGPTSignIn = Depends(get_chatgpt_sign_in),
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    factory: ProviderFactory = Depends(get_provider_factory),
) -> Response:
    """The browser arrives here from OpenAI with no session; the one-time state proves it."""
    callback = SignInCallback(state=state, code=code, client_id=client_id, issuer=iss, error=error)
    try:
        with provider_errors_to_http():
            outcome = await sign_in.finish(callback)
    except UnknownSignInError as unknown_sign_in:
        return PlainTextResponse(
            str(unknown_sign_in),
            status_code=status.HTTP_400_BAD_REQUEST,
            headers=PRIVATE_HEADERS,
        )
    if outcome.failure is None and outcome.connection_id is not None:
        background_tasks.add_task(
            run_and_store_connection_test,
            outcome.connection_id,
            connections=connections,
            factory=factory,
        )
    return RedirectResponse(
        _console_address(outcome), status_code=status.HTTP_303_SEE_OTHER, headers=PRIVATE_HEADERS
    )
