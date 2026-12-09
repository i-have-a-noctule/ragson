from ragson_agent.errors import RagsonAgentError


class InvalidSweepError(RagsonAgentError):
    def __init__(self, *, parameter: str, reason: str) -> None:
        self.parameter = parameter
        self.reason = reason
        super().__init__(f"cannot sweep {parameter!r}: {reason}")


class UnknownCaseError(RagsonAgentError):
    def __init__(self, *, experiment_id: str, case_id: str) -> None:
        self.experiment_id = experiment_id
        self.case_id = case_id
        super().__init__(f"experiment {experiment_id} has no case {case_id}")


class UnknownConnectionTypeError(RagsonAgentError):
    def __init__(self, *, connection_type: str, known_types: list[str]) -> None:
        self.connection_type = connection_type
        self.known_types = known_types
        super().__init__(
            f"unknown connection type {connection_type!r}; known: {', '.join(known_types)}"
        )
