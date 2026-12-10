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


class ExperimentStillRunningError(Exception):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(f"experiment {experiment_id} is still running; wait for it to finish")
