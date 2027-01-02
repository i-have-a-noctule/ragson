import re

from ragson_sdk.core.errors import (
    ProviderAuthenticationError,
    ProviderPlanLimitError,
    ProviderRateLimitError,
    ProviderSignInExpiredError,
)
from ragson_server.infrastructure.connections.schemas import ConnectionFailureCause

ERROR_CAUSES: tuple[tuple[type[Exception], ConnectionFailureCause], ...] = (
    # The first two are narrower kinds of the last two, so they come first.
    (ProviderSignInExpiredError, ConnectionFailureCause.SIGN_IN_EXPIRED),
    (ProviderPlanLimitError, ConnectionFailureCause.PLAN_LIMIT_REACHED),
    (ProviderAuthenticationError, ConnectionFailureCause.KEY_REJECTED),
    (ProviderRateLimitError, ConnectionFailureCause.RATE_LIMITED),
)

# Provider errors reach us as text (litellm wraps every vendor), so the cause is read from it.
FAILURE_PATTERNS: tuple[tuple[ConnectionFailureCause, re.Pattern[str]], ...] = (
    (
        ConnectionFailureCause.KEY_REJECTED,
        re.compile(
            r"AuthenticationError|PermissionDenied|\b401\b|\b403\b|invalid.{0,10}api.?key", re.I
        ),
    ),
    (
        ConnectionFailureCause.UNKNOWN_MODEL,
        re.compile(
            r"unknown model|model.{0,40}(not found|does not exist|not exist|not supported)"
            r"|model_not_found|invalid model|no such model",
            re.I,
        ),
    ),
    (ConnectionFailureCause.TIMEOUT, re.compile(r"timed? ?out|Timeout", re.I)),
    (
        ConnectionFailureCause.UNREACHABLE,
        re.compile(
            r"connection refused|APIConnectionError|name or service not known"
            r"|nodename nor servname|failed to resolve|getaddrinfo",
            re.I,
        ),
    ),
    (ConnectionFailureCause.WRONG_URL, re.compile(r"NotFoundError|\b404\b|not[ _]found", re.I)),
    (ConnectionFailureCause.RATE_LIMITED, re.compile(r"RateLimit|\b429\b|quota", re.I)),
)


def failure_cause_of(error: Exception) -> ConnectionFailureCause | None:
    # A live model listing wraps the error of the provider.
    for typed_error in (error, error.__cause__):
        for error_type, cause in ERROR_CAUSES:
            if isinstance(typed_error, error_type):
                return cause
    message = str(error)
    return next(
        (cause for cause, pattern in FAILURE_PATTERNS if pattern.search(message)),
        None,
    )
