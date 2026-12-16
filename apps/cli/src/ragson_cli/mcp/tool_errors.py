from collections.abc import Generator
from contextlib import contextmanager
from http import HTTPStatus

from fastmcp.exceptions import ToolError

from ragson_cli.errors import (
    BackendUnreachableError,
    InboxPathError,
    MissingAdminTokenError,
    MissingInboxError,
    RagsonApiError,
    UnexpectedResponseError,
)
from ragson_cli.mcp.errors import (
    ConflictingArgumentsError,
    InvalidIndexReferenceError,
    InvalidSweepError,
    MissingArgumentError,
    UnknownCaseError,
    UnknownContenderError,
    UnknownEvaluatorError,
    UnknownKnowledgeBaseError,
)

START_RAGSON_HINT = "Start Ragson with `docker compose up -d`, then call get_status."
TOKEN_MISMATCH_HINT = (
    "The admin token of the MCP server does not match ADMIN_API_TOKEN of the server. Ask the user "
    "to run `docker compose up -d --force-recreate` in the Ragson folder."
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
        raise ToolError(f"{error}. Call get_status for the inbox files you can use.") from error
    except UnknownCaseError as error:
        raise ToolError(
            f"{error}. Call get_experiment with case_filter all for the case ids."
        ) from error
    except UnknownKnowledgeBaseError as error:
        raise ToolError(f"{error}. Call get_knowledge_base without an id to list them.") from error
    except UnknownEvaluatorError as error:
        raise ToolError(
            f"{error}. Call get_status with catalog evaluators, or save_evaluator."
        ) from error
    except InvalidIndexReferenceError as error:
        raise ToolError(f"{error}. Copy the id from get_knowledge_base.") from error
    except (
        MissingAdminTokenError,
        UnexpectedResponseError,
        InvalidSweepError,
        ConflictingArgumentsError,
        MissingArgumentError,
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
