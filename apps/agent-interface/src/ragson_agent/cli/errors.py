from ragson_agent.errors import RagsonAgentError


class CliInputError(RagsonAgentError):
    pass


class SecretInputError(CliInputError):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)


class SettingFormatError(CliInputError):
    def __init__(self, *, raw_setting: str) -> None:
        self.raw_setting = raw_setting
        super().__init__(f"--setting {raw_setting!r} must be key=value")
