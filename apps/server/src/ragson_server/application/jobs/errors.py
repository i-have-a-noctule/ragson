class UnknownJobError(Exception):
    def __init__(self, job_id: str) -> None:
        super().__init__(f"job not found: {job_id}")
        self.job_id = job_id


class UnreadableExperimentError(Exception):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(
            f"experiment {experiment_id} was saved in a format this version cannot read"
        )


class ExperimentNotRescorableError(Exception):
    def __init__(self, *, experiment_id: str, reason: str) -> None:
        self.experiment_id = experiment_id
        self.reason = reason
        super().__init__(f"experiment {experiment_id} cannot be re-scored: {reason}")


class ExperimentNotResumableError(Exception):
    def __init__(self, *, experiment_id: str, reason: str) -> None:
        self.experiment_id = experiment_id
        self.reason = reason
        super().__init__(f"experiment {experiment_id} cannot be resumed: {reason}")


class ExperimentStillRunningError(Exception):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(f"experiment {experiment_id} is still running; wait for it to finish")


class ExperimentNotRunningError(Exception):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(f"experiment {experiment_id} is not running; there is nothing to cancel")


class ExperimentStoppedError(Exception):
    """A provider account pauses, so every later answer of the experiment would fail too."""


class UnknownExperimentRunError(LookupError):
    def __init__(self, *, experiment_id: str, case_id: str, contender_id: str) -> None:
        self.experiment_id = experiment_id
        self.case_id = case_id
        self.contender_id = contender_id
        super().__init__(
            f"experiment {experiment_id} has no run of contender {contender_id} on case {case_id}"
        )


class ContenderCannotCallToolsError(ValueError):
    def __init__(self, *, contender_name: str, model: str, can_inject_passages: bool) -> None:
        self.contender_name = contender_name
        self.model = model
        remedy = (
            "Pick another language model for it, or inject the passages."
            if can_inject_passages
            else "Pick another language model for it."
        )
        super().__init__(
            f"{contender_name} answers through tools, but {model} cannot call tools. {remedy}"
        )


class CustomEvaluatorsNeedDecisionModelError(ValueError):
    def __init__(self) -> None:
        super().__init__(
            "custom evaluators need a decision model; choose one for the decision role in Models"
        )
