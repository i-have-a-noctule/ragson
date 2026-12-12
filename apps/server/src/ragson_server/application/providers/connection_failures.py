import re

from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError
from ragson_server.infrastructure.connections.schemas import ConnectionFailureCause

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
    if isinstance(error, ProviderAuthenticationError):
        return ConnectionFailureCause.KEY_REJECTED
    if isinstance(error, ProviderRateLimitError):
        return ConnectionFailureCause.RATE_LIMITED
    message = str(error)
    return next(
        (cause for cause, pattern in FAILURE_PATTERNS if pattern.search(message)),
        None,
    )
