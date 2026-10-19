class LocalModelError(Exception):
    pass


class LocalModelNotDownloadedError(LocalModelError):
    def __init__(self, *, model_id: str) -> None:
        self.model_id = model_id
        super().__init__(f"local model {model_id} is not downloaded; download it from Providers")


class LocalModelInspectionError(LocalModelError):
    pass


class LocalModelDownloadError(LocalModelError):
    def __init__(self, *, model_id: str, cause: str) -> None:
        self.model_id = model_id
        super().__init__(f"downloading local model {model_id} failed: {cause}")
