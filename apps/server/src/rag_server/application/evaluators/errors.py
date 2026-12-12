class EvaluatorNotFoundError(LookupError):
    def __init__(self, *, evaluator_id: str) -> None:
        self.evaluator_id = evaluator_id
        super().__init__(f"evaluator not found: {evaluator_id}")


class EvaluatorNameTakenError(ValueError):
    def __init__(self, *, name: str) -> None:
        self.name = name
        super().__init__(f"an evaluator named {name!r} already exists")


class BuiltInEvaluatorReadOnlyError(ValueError):
    def __init__(self, *, evaluator_id: str) -> None:
        self.evaluator_id = evaluator_id
        super().__init__(f"{evaluator_id} is a built-in evaluator; save a copy to change it")


class UnknownEvaluatorError(ValueError):
    def __init__(self, *, evaluator_id: str) -> None:
        self.evaluator_id = evaluator_id
        super().__init__(
            f"no evaluator {evaluator_id}; it was deleted or never existed, "
            "so pick another one in Prompts"
        )


class EvaluatorTrialNeedsDecisionModelError(ValueError):
    def __init__(self) -> None:
        super().__init__(
            "a trial needs a decision model; choose one for the decision role in Models"
        )


class TrialAnswerMissingError(ValueError):
    def __init__(self, *, experiment_id: str, case_id: str, contender_id: str) -> None:
        self.experiment_id = experiment_id
        self.case_id = case_id
        self.contender_id = contender_id
        super().__init__(
            f"contender {contender_id} has no stored answer for case {case_id} of experiment "
            f"{experiment_id}; pick an answer of a finished run"
        )
