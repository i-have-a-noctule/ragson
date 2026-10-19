import calendar
import json
from abc import ABC, abstractmethod
from datetime import datetime
from typing import ClassVar, final

from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.schemas import ExamplePair, PromptName

DATE_JOIN = "\n\n"
EXAMPLE_HEADER = "Examples"
EXAMPLE_NUMBERING = "Example {number}"
EXAMPLE_INPUT_PREFIX = "Input: "
EXAMPLE_OUTPUT_PREFIX = "Output: "


class Prompt(ABC):
    family: ClassVar[str] = "prompt"
    name: ClassVar[PromptName]
    examples: ClassVar[tuple[ExamplePair, ...]] = ()

    @final
    def generate(self, request: FrozenModel, *, now: datetime | None = None) -> str:
        date_line = f"Today's date: {self.current_date(now)}."
        dated = f"{date_line}{DATE_JOIN}{self._render(request)}"
        if not self.examples:
            return dated
        example_lines = DATE_JOIN.join(
            f"{EXAMPLE_NUMBERING.format(number=index + 1)}\n"
            f"{EXAMPLE_INPUT_PREFIX}{json.dumps(pair.example_input, ensure_ascii=False)}\n"
            f"{EXAMPLE_OUTPUT_PREFIX}{pair.example_output}"
            for index, pair in enumerate(self.examples)
        )
        return f"{dated}{DATE_JOIN}{EXAMPLE_HEADER}\n{example_lines}"

    @abstractmethod
    def _render(self, request: FrozenModel) -> str: ...

    def current_date(self, now: datetime | None = None) -> str:
        moment = now if now is not None else datetime.now()
        return f"{moment.day} {calendar.month_name[moment.month]} {moment.year}"
