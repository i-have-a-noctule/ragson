from ragson_sdk.core.errors import RagSdkError


class AuthoringError(RagSdkError):
    pass


class EmptyCompositionError(AuthoringError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"there are no files to organise for {knowledge_base_id}")


class CompositionTooLargeError(AuthoringError):
    def __init__(self, *, files: int, limit: int) -> None:
        self.files = files
        self.limit = limit
        super().__init__(f"there are {files} files; the limit is {limit}. Upload fewer files")


class TopicClusteringContractError(AuthoringError):
    def __init__(self, *, clusterer: str, reason: str) -> None:
        self.clusterer = clusterer
        self.reason = reason
        super().__init__(f"topic clusterer {clusterer} broke its contract: {reason}")


class BundleValidatorUnavailableError(AuthoringError):
    def __init__(self, *, validator: str, reason: str) -> None:
        self.validator = validator
        self.reason = reason
        super().__init__(f"bundle validator {validator} could not run: {reason}")


class BundleOutputExistsError(AuthoringError):
    def __init__(self, *, root: str) -> None:
        self.root = root
        super().__init__(f"bundle output directory already exists: {root}")


class AgentPlanError(AuthoringError):
    def __init__(self, *, step: str, reason: str) -> None:
        self.step = step
        self.reason = reason
        super().__init__(
            f"the agent could not {step}: {reason}. Try again, or organise with local clustering"
        )
