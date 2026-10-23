class DatasetGenerationAgentError(Exception):
    pass


class EmptyKnowledgeBaseError(DatasetGenerationAgentError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"knowledge base {knowledge_base_id} has no concepts to write cases from")


class NoUsableCasesError(DatasetGenerationAgentError):
    def __init__(self, *, cases_dropped: int) -> None:
        self.cases_dropped = cases_dropped
        super().__init__(
            f"the agent wrote no case that passed the evidence check ({cases_dropped} dropped); "
            "try again or pick a stronger language model"
        )


class GenerationRunError(DatasetGenerationAgentError):
    def __init__(self, *, step: str, reason: str) -> None:
        self.step = step
        self.reason = reason
        super().__init__(f"the agent could not {step}: {reason}")
