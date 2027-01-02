from collections.abc import Sequence
from typing import ClassVar, override

from ragson_sdk.answering.approaches import instruction_with_approach
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.prompts.passages import passage_block
from ragson_sdk.prompts.schemas import PromptName
from ragson_sdk.tables.profile_text import table_id_of_card

MAX_ANSWER_PASSAGE_CHARACTERS = 1500
# The model needs the name of every column to write SQL, and a cut card hides some.
MAX_TABLE_CARD_CHARACTERS = 6000
PASSAGE_SEPARATOR = "\n\n"

NO_MECHANICS = ""
ANSWER_ROLE_LINE = "You answer a question from the numbered passages in the user message."

CITED_PASSAGES_PREFIX = "Passages used:"

CITE_FIRST_MECHANICS = f"""First write one line that starts with "{CITED_PASSAGES_PREFIX}" and \
lists the numbers of the passages that support the answer, for example \
"{CITED_PASSAGES_PREFIX} 1, 3". Write that line as plain text, with only numbers from the passage \
list, and no Markdown. Keep that prefix in English, whatever the language of the question. Write \
"{CITED_PASSAGES_PREFIX} none" when no passage helps. Then write the answer from those passages \
only."""

SEARCH_TOOL_ROLE_LINE = """You answer a question from a knowledge base that you search with the \
search tool. Each search runs the retrieval pipeline and returns passages with their path, title, \
trust tier and status."""

SEARCH_TOOL_MECHANICS = """Search with the names, codes and key words of one topic, not the full \
question. Search each topic of the question on its own. Add a filter only when the question names \
a document type, tag, status, trust tier or folder.
Stop rule: stop when each part of the question has a cited passage, or when two searches with \
different words find nothing new. Then answer directly, WITHOUT calling the tool again."""


class AnswerInstructionPrompt(Prompt):
    """An answer prompt: its role line, the approach of the contender, its mechanics, the rules."""

    role_line: ClassVar[str]
    mechanics: ClassVar[str] = NO_MECHANICS

    def __init__(self, *, approach_text: str = "") -> None:
        self._approach_text = approach_text

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return instruction_with_approach(self.role_line, self._approach_text, self.mechanics)


class AnswerPassage(FrozenModel):
    passage_number: int
    concept_path: str
    trust_tier: str
    status: str
    text: str


class AnswerPromptRequest(FrozenModel):
    question: str
    passages: tuple[AnswerPassage, ...]


def prompt_text(chunk: RetrievedChunk) -> str:
    """A parent is the context the index chose, so it reaches the model whole. So do SQL rows."""
    is_parent = chunk.signals.matched_text is not None
    is_query_result = chunk.signals.found_by == "query_table"
    if is_parent or is_query_result:
        return chunk.text
    is_table_card = table_id_of_card(chunk.text) is not None
    limit = MAX_TABLE_CARD_CHARACTERS if is_table_card else MAX_ANSWER_PASSAGE_CHARACTERS
    return chunk.text[:limit]


def answer_prompt_request(question: str, chunks: Sequence[RetrievedChunk]) -> AnswerPromptRequest:
    return AnswerPromptRequest(
        question=question,
        passages=tuple(
            AnswerPassage(
                passage_number=passage_number,
                concept_path=chunk.concept_path,
                trust_tier=chunk.concept.trust_tier,
                status=chunk.concept.status,
                text=prompt_text(chunk),
            )
            for passage_number, chunk in enumerate(chunks, start=1)
        ),
    )


class AnswerPrompt(AnswerInstructionPrompt):
    name = PromptName.ANSWER_GENERATE
    shows_date = True
    role_line = ANSWER_ROLE_LINE

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = AnswerPromptRequest.model_validate(request)
        passages_block = PASSAGE_SEPARATOR.join(
            passage_block(
                f"{passage.passage_number}. ({passage.concept_path}) "
                f"trust={passage.trust_tier} status={passage.status}",
                passage.text,
            )
            for passage in prompt_request.passages
        )
        return f"Question: {prompt_request.question}\n\nPassages:\n{passages_block}"


class CiteFirstAnswerPrompt(AnswerPrompt):
    name = PromptName.ANSWER_CITE_FIRST
    mechanics = CITE_FIRST_MECHANICS


class SearchToolPromptRequest(FrozenModel):
    question: str
    max_searches: int


class SearchToolAnswerPrompt(AnswerInstructionPrompt):
    name = PromptName.ANSWER_SEARCH_TOOL
    shows_date = True
    role_line = SEARCH_TOOL_ROLE_LINE
    mechanics = SEARCH_TOOL_MECHANICS

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = SearchToolPromptRequest.model_validate(request)
        return (
            f"Question: {prompt_request.question}\n\n"
            f"Searches: at most {prompt_request.max_searches}."
        )
