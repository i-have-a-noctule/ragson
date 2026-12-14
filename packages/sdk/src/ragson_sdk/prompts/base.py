import calendar
import json
from abc import ABC, abstractmethod
from datetime import datetime
from hashlib import sha256
from typing import ClassVar, final

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest
from ragson_sdk.prompts.schemas import ExamplePair, PromptName

SECTION_JOIN = "\n\n"
EXAMPLE_HEADER = "Examples"
EXAMPLE_NUMBERING = "Example {number}"
EXAMPLE_INPUT_PREFIX = "Input: "
EXAMPLE_OUTPUT_PREFIX = "Output: "
PROMPT_VERSION_LENGTH = 12


def prompt_version_of(instruction: str) -> str:
    return sha256(instruction.encode()).hexdigest()[:PROMPT_VERSION_LENGTH]


# The instruction goes in the system message and never holds a per-call value, so providers can
# cache it as a prefix shared by every call; the per-call data, the date included, goes after it.
class Prompt(ABC):
    family: ClassVar[str] = "prompt"
    name: ClassVar[PromptName]
    examples: ClassVar[tuple[ExamplePair, ...]] = ()
    shows_date: ClassVar[bool] = False

    @final
    def instruction(self, request: FrozenModel) -> str:
        instruction = self._instruction(request)
        if not self.examples:
            return instruction
        example_lines = SECTION_JOIN.join(
            f"{EXAMPLE_NUMBERING.format(number=index + 1)}\n"
            f"{EXAMPLE_INPUT_PREFIX}{json.dumps(pair.example_input, ensure_ascii=False)}\n"
            f"{EXAMPLE_OUTPUT_PREFIX}{pair.example_output}"
            for index, pair in enumerate(self.examples)
        )
        return f"{instruction}{SECTION_JOIN}{EXAMPLE_HEADER}\n{example_lines}"

    @final
    def data(self, request: FrozenModel, *, now: datetime | None = None) -> str:
        data = self._data(request)
        if not self.shows_date:
            return data
        return f"Today's date: {self.current_date(now)}.{SECTION_JOIN}{data}"

    @final
    def version(self, request: FrozenModel) -> str:
        return prompt_version_of(self.instruction(request))

    @final
    def messages(
        self, request: FrozenModel, *, now: datetime | None = None
    ) -> tuple[ChatMessage, ChatMessage]:
        return (
            ChatMessage.system(self.instruction(request)),
            ChatMessage.user(self.data(request, now=now)),
        )

    @final
    def completion_request(
        self,
        request: FrozenModel,
        *,
        now: datetime | None = None,
        temperature: float | None = None,
    ) -> CompletionRequest:
        return CompletionRequest(
            messages=self.messages(request, now=now),
            prompt_name=self.name.value,
            prompt_version=self.version(request),
            temperature=temperature,
        )

    @abstractmethod
    def _instruction(self, request: FrozenModel) -> str: ...

    @abstractmethod
    def _data(self, request: FrozenModel) -> str: ...

    def current_date(self, now: datetime | None = None) -> str:
        moment = now if now is not None else datetime.now()
        return f"{moment.day} {calendar.month_name[moment.month]} {moment.year}"
