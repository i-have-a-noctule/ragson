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
