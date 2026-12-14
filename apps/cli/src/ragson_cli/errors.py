from pathlib import Path


class RagsonAgentError(Exception):
    pass


class RagsonApiError(RagsonAgentError):
    def __init__(self, *, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(f"Ragson API answered {status_code}: {detail}")


class BackendUnreachableError(RagsonAgentError):
    def __init__(self, *, api_url: str) -> None:
        self.api_url = api_url
        super().__init__(f"Ragson API is not reachable at {api_url}")


class UnexpectedResponseError(RagsonAgentError):
    def __init__(self, *, path: str) -> None:
        self.path = path
        super().__init__(f"Ragson API answered {path} with a body that is not JSON")


class MissingAdminTokenError(RagsonAgentError):
    def __init__(self) -> None:
        super().__init__("ADMIN_API_TOKEN is not set: run scripts/ensure-env.sh or make install")


class InboxPathError(RagsonAgentError):
    def __init__(self, *, requested_path: str, reason: str) -> None:
        self.requested_path = requested_path
        self.reason = reason
        super().__init__(f"inbox path {requested_path!r} refused: {reason}")


class MissingInboxError(RagsonAgentError):
    def __init__(self, *, inbox_directory: Path) -> None:
        self.inbox_directory = inbox_directory
        super().__init__(f"the inbox folder {inbox_directory} does not exist")


class UnknownConnectionTypeError(RagsonAgentError):
    def __init__(self, *, connection_type: str, known_types: list[str]) -> None:
        self.connection_type = connection_type
        self.known_types = known_types
        super().__init__(
            f"unknown connection type {connection_type!r}; known: {', '.join(known_types)}"
        )
