class ChatGPTPlanError(Exception):
    pass


class ChatGPTSignInError(ChatGPTPlanError):
    """OpenAI or its answer refused the sign-in. The message never holds a token or a code."""


class ChatGPTAuthUnavailableError(ChatGPTPlanError):
    """The sign-in service of OpenAI gave no usable answer, so the session stays as it was."""


class ChatGPTSessionEndedError(ChatGPTPlanError):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__("the ChatGPT sign-in has ended; continue with ChatGPT again")
