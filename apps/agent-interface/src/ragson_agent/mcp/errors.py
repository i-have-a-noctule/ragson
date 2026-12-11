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


class UnknownContenderError(RagsonAgentError):
    def __init__(self, *, experiment_id: str, contender: str, contender_names: list[str]) -> None:
        self.experiment_id = experiment_id
        self.contender = contender
        self.contender_names = contender_names
        super().__init__(
            f"experiment {experiment_id} has no contender {contender!r}; "
            f"its contenders are {', '.join(contender_names)}"
        )
