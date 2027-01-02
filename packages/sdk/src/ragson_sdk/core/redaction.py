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
        for written_form in _written_forms(secret):
            message = message.replace(written_form, REDACTED_PLACEHOLDER)
    return message


def _written_forms(secret: str) -> tuple[str, str, str]:
    """An HTTP error shows a header as Python writes it, with each line break escaped."""
    return secret, repr(secret)[1:-1], repr(secret.encode())[2:-1]
