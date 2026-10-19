from collections.abc import Iterable

REDACTED_PLACEHOLDER = "[redacted]"
MINIMUM_REDACTABLE_LENGTH = 4


def redact_secrets(message: str, secrets: Iterable[str]) -> str:
    redactable_secrets = sorted(
        (secret for secret in secrets if len(secret) >= MINIMUM_REDACTABLE_LENGTH),
        key=len,
        reverse=True,
    )
    for secret in redactable_secrets:
        message = message.replace(secret, REDACTED_PLACEHOLDER)
    return message
