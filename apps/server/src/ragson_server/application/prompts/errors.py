class PromptNotFoundError(LookupError):
    def __init__(self, *, prompt_id: str) -> None:
        self.prompt_id = prompt_id
        super().__init__(f"prompt not found: {prompt_id}")


class PromptNameTakenError(ValueError):
    def __init__(self, *, name: str) -> None:
        self.name = name
        super().__init__(f"a prompt named {name!r} already exists")


class BuiltInPromptReadOnlyError(ValueError):
    def __init__(self, *, prompt_id: str) -> None:
        self.prompt_id = prompt_id
        super().__init__(f"{prompt_id} is a built-in approach; save a copy to change it")


class UnknownAnswerApproachError(ValueError):
    def __init__(self, *, approach_id: str) -> None:
        self.approach_id = approach_id
        super().__init__(
            f"no answer approach {approach_id}; it was deleted or never existed, "
            "so pick another answer approach for the contender"
        )
