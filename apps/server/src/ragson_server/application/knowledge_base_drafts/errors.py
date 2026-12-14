class KnowledgeBaseDraftError(Exception):
    pass


class InvalidKnowledgeBaseIdError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"invalid knowledge base id {knowledge_base_id!r}: use 1-37 lowercase letters, "
            "digits or underscores, starting with a letter or digit"
        )


class KnowledgeBaseIdConflictError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str, conflicting_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.conflicting_id = conflicting_id
        super().__init__(
            f"knowledge base id {knowledge_base_id!r} is too close to {conflicting_id!r}: "
            "their vector collections would collide; choose another name"
        )


class BuiltInKnowledgeBaseError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"{knowledge_base_id} is a built-in knowledge base; only uploaded ones can be changed"
        )


class DraftInProgressError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"a draft of {knowledge_base_id} is still being processed")


class UnknownDraftError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"no draft exists for {knowledge_base_id}")


class DraftNotReadyError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str, status: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.status = status
        super().__init__(f"the draft of {knowledge_base_id} is {status}, not ready to publish")


class UploadLimitExceededError(KnowledgeBaseDraftError):
    def __init__(self, *, limit_name: str, limit: int, actual: int) -> None:
        self.limit_name = limit_name
        self.limit = limit
        self.actual = actual
        super().__init__(f"upload exceeds the {limit_name} limit: {actual} > {limit}")


class UnsupportedUploadError(KnowledgeBaseDraftError):
    def __init__(self, *, file_name: str) -> None:
        self.file_name = file_name
        super().__init__(f"unsupported file: {file_name!r}")


class UnknownDraftFileError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str, file_path: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.file_path = file_path
        super().__init__(f"no file {file_path!r} in the draft of {knowledge_base_id}")


class KnowledgeBaseBusyError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str, reason: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.reason = reason
        super().__init__(f"{knowledge_base_id} cannot be deleted now: {reason}")


class EmptyUploadError(KnowledgeBaseDraftError):
    def __init__(self) -> None:
        super().__init__("select at least one file to upload")


class ImportedKnowledgeBaseError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"{knowledge_base_id} was imported as an OKF bundle and is kept as uploaded; "
            "import a new bundle under another name instead of adding documents"
        )


class BundleArchiveError(KnowledgeBaseDraftError):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__(f"the OKF bundle could not be read: {reason}")


class OrganiserUnavailableError(KnowledgeBaseDraftError):
    def __init__(self, *, composer: str, reason: str) -> None:
        self.composer = composer
        self.reason = reason
        super().__init__(f"{composer} cannot organise documents now: {reason}")


class KnowledgeBaseExistsError(KnowledgeBaseDraftError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"a knowledge base with the id {knowledge_base_id} already exists")
