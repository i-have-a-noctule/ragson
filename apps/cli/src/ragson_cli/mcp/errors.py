from ragson_cli.errors import RagsonAgentError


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


class MissingArgumentError(RagsonAgentError):
    def __init__(self, *, argument: str, reason: str) -> None:
        self.argument = argument
        self.reason = reason
        super().__init__(f"pass {argument}: {reason}")


class ConflictingArgumentsError(RagsonAgentError):
    def __init__(self, *, arguments: list[str], reason: str) -> None:
        self.arguments = arguments
        self.reason = reason
        super().__init__(f"do not pass {' with '.join(arguments)}: {reason}")


class UnknownKnowledgeBaseError(RagsonAgentError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"no knowledge base or draft {knowledge_base_id!r}")


class InvalidIndexReferenceError(RagsonAgentError):
    def __init__(self, *, reference: str, expected_form: str) -> None:
        self.reference = reference
        self.expected_form = expected_form
        super().__init__(f"{reference!r} is not an index reference of the form {expected_form}")


class UnknownEvaluatorError(RagsonAgentError):
    def __init__(self, *, evaluator_ids: list[str], known_ids: list[str]) -> None:
        self.evaluator_ids = evaluator_ids
        self.known_ids = known_ids
        super().__init__(
            f"no evaluator {', '.join(evaluator_ids)}; the evaluators are {', '.join(known_ids)}"
        )
