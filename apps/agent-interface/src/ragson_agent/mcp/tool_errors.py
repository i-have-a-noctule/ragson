from collections.abc import Generator
from contextlib import contextmanager
from http import HTTPStatus

from fastmcp.exceptions import ToolError

from ragson_agent.errors import (
    BackendUnreachableError,
    InboxPathError,
    MissingAdminTokenError,
    MissingInboxError,
    RagsonApiError,
    UnexpectedResponseError,
    UnknownConnectionTypeError,
)
from ragson_agent.mcp.errors import InvalidSweepError, UnknownCaseError, UnknownContenderError

START_RAGSON_HINT = "Start Ragson with `make up` (or `make dev`), then call get_status."
TOKEN_MISMATCH_HINT = (
    "ADMIN_API_TOKEN in .env does not match the server. Restart the server and the MCP "
    "server after scripts/ensure-env.sh wrote the token."
)


@contextmanager
def api_errors_to_tool_errors() -> Generator[None]:
    try:
        yield
    except BackendUnreachableError as error:
        raise ToolError(f"{error} {START_RAGSON_HINT}") from error
    except RagsonApiError as error:
        raise ToolError(_message_of(error)) from error
    except (InboxPathError, MissingInboxError) as error:
        raise ToolError(f"{error}. Call list_inbox_files for the files you can use.") from error
    except UnknownCaseError as error:
        raise ToolError(f"{error}. Call list_experiment_cases for the case ids.") from error
    except (
        MissingAdminTokenError,
        UnexpectedResponseError,
        InvalidSweepError,
        UnknownConnectionTypeError,
        UnknownContenderError,
    ) as error:
        raise ToolError(str(error)) from error


def _message_of(error: RagsonApiError) -> str:
    if error.status_code == HTTPStatus.UNAUTHORIZED:
        return TOKEN_MISMATCH_HINT
    if error.status_code == HTTPStatus.NOT_FOUND:
        return f"Not found: {error.detail}. List the records first to get a valid id."
    if error.status_code == HTTPStatus.CONFLICT:
        return f"Not possible now: {error.detail}"
    return error.detail
