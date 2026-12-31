from ragson_server.application.chatgpt_plan.schemas import SignInFailure


class UnknownSignInError(Exception):
    """The state is not from this server, was used before or is too old."""

    def __init__(self) -> None:
        super().__init__("This sign-in is no longer valid. Start it again in Ragson.")


class SignInRefusedError(Exception):
    def __init__(self, failure: SignInFailure, *, reason: str) -> None:
        self.failure: SignInFailure = failure
        self.reason = reason
        super().__init__(reason)
