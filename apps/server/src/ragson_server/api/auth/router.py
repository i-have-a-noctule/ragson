from fastapi import APIRouter, Depends, Request, Response, status

from ragson_server.api.auth.cookies import clear_session_cookie, session_cookie, set_session_cookie
from ragson_server.api.auth.dependencies import (
    auth_errors_to_http,
    reject_cross_site,
    require_session,
)
from ragson_server.api.auth.schemas import (
    AuthSessionResponse,
    PasswordChangeBody,
    SetupBody,
    SignInBody,
)
from ragson_server.api.providers.dependencies import InputRedactingRoute
from ragson_server.application.auth.schemas import (
    AdminCredentials,
    AdminSession,
    AuthState,
    PasswordChange,
)
from ragson_server.application.auth.service import AdminAuthService
from ragson_server.application.auth.setup_token import SetupTokenHolder
from ragson_server.composition import get_admin_auth_service, get_admin_setup
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"], route_class=InputRedactingRoute)
same_site_writes = [Depends(reject_cross_site)]


def _session_response(state: AuthState, remember_device_days: int) -> AuthSessionResponse:
    return AuthSessionResponse(
        setup_required=state.setup_required,
        signed_in=state.username is not None,
        username=state.username,
        remember_device_days=remember_device_days,
    )


def _signed_in_response(username: str, remember_device_days: int) -> AuthSessionResponse:
    return AuthSessionResponse(
        setup_required=False,
        signed_in=True,
        username=username,
        remember_device_days=remember_device_days,
    )


@router.get("/session", response_model=AuthSessionResponse)
async def read_session(
    request: Request, auth: AdminAuthService = Depends(get_admin_auth_service)
) -> AuthSessionResponse:
    with auth_errors_to_http():
        state = await auth.state(session_cookie(request))
    return _session_response(state, auth.remember_device_days)


@router.post(
    "/setup",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=same_site_writes,
)
async def set_up_admin(
    body: SetupBody,
    request: Request,
    response: Response,
    auth: AdminAuthService = Depends(get_admin_auth_service),
    setup_token: SetupTokenHolder = Depends(get_admin_setup),
) -> AuthSessionResponse:
    with auth_errors_to_http():
        issued = await auth.set_up(
            setup_token=setup_token,
            claimed_token=body.setup_token,
            credentials=AdminCredentials(
                username=body.username,
                password=body.password,
                remember_device=body.remember_device,
            ),
        )
    set_session_cookie(response, request, issued)
    logger.info("admin_set_up", username=issued.username)
    return _signed_in_response(issued.username, auth.remember_device_days)


@router.post("/sign-in", response_model=AuthSessionResponse, dependencies=same_site_writes)
async def sign_in(
    body: SignInBody,
    request: Request,
    response: Response,
    auth: AdminAuthService = Depends(get_admin_auth_service),
) -> AuthSessionResponse:
    with auth_errors_to_http():
        issued = await auth.sign_in(
            AdminCredentials(
                username=body.username,
                password=body.password,
                remember_device=body.remember_device,
            )
        )
    set_session_cookie(response, request, issued)
    logger.info("admin_signed_in", username=issued.username)
    return _signed_in_response(issued.username, auth.remember_device_days)


@router.post("/sign-out", status_code=status.HTTP_204_NO_CONTENT, dependencies=same_site_writes)
async def sign_out(
    request: Request,
    session: AdminSession = Depends(require_session),
    auth: AdminAuthService = Depends(get_admin_auth_service),
) -> Response:
    with auth_errors_to_http():
        await auth.sign_out()
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response, request)
    logger.info("admin_signed_out", username=session.username)
    return response


@router.put("/password", response_model=AuthSessionResponse, dependencies=same_site_writes)
async def change_password(
    body: PasswordChangeBody,
    request: Request,
    response: Response,
    session: AdminSession = Depends(require_session),
    auth: AdminAuthService = Depends(get_admin_auth_service),
) -> AuthSessionResponse:
    with auth_errors_to_http():
        issued = await auth.change_password(
            PasswordChange(current_password=body.current_password, new_password=body.new_password),
            remember_device=session.remember_device,
        )
    set_session_cookie(response, request, issued)
    logger.info("admin_password_changed", username=session.username)
    return _signed_in_response(issued.username, auth.remember_device_days)
