class ExperimentReportError(Exception):
    pass


class UnknownContenderError(ExperimentReportError):
    def __init__(self, *, experiment_id: str, contender_id: str) -> None:
        self.experiment_id = experiment_id
        self.contender_id = contender_id
        super().__init__(f"experiment {experiment_id} has no contender {contender_id}")


class SelfDuelError(ExperimentReportError):
    def __init__(self, *, contender_id: str) -> None:
        self.contender_id = contender_id
        super().__init__(f"a duel needs two different contenders, got {contender_id} twice")
