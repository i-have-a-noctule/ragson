from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

from ragson_sdk.answering.approaches import (
    BUILT_IN_APPROACHES,
    BUILT_IN_APPROACHES_BY_ID,
    DIRECT_APPROACH,
)
from ragson_sdk.answering.contract import ANSWER_CONTRACT
from ragson_sdk.answering.prompts import (
    AnswerInstructionPrompt,
    AnswerPrompt,
    AnswerPromptRequest,
    CiteFirstAnswerPrompt,
    SearchToolAnswerPrompt,
    SearchToolPromptRequest,
)
from ragson_sdk.answering.schemas import AnswerApproach, BuiltInApproach
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.strategies.rag_strategies.just_grep_prompts import (
    AgentNavigationPrompt,
    AgentNavigationWithoutGraphPrompt,
    ForcedAnswerPrompt,
    ForcedAnswerRequest,
    NavigationRequest,
)
from ragson_server.application.prompts.errors import (
    BuiltInPromptReadOnlyError,
    PromptNameTakenError,
    PromptNotFoundError,
    UnknownAnswerApproachError,
)
from ragson_server.application.prompts.schemas import (
    AnswerApproachChoice,
    PromptDetail,
    PromptEntry,
    PromptList,
    PromptWrite,
    RenderedPrompt,
)
from ragson_server.infrastructure.app_database.base import PromptStore
from ragson_server.infrastructure.app_database.errors import SavedPromptNameTakenError
from ragson_server.infrastructure.app_database.schemas import SavedPromptRecord

SAVED_PROMPT_ID_PREFIX = "prm_"
SAVED_PROMPT_ID_LENGTH = 12


@dataclass(frozen=True, slots=True)
class _AnswerPromptUse:
    prompt_class: type[AnswerInstructionPrompt]
    used_by: str
    sample_request: FrozenModel


# The instruction of an answer prompt holds no per-call value, so an empty request renders it.
ANSWER_PROMPT_USES: tuple[_AnswerPromptUse, ...] = (
    _AnswerPromptUse(
        AnswerPrompt,
        "Answer style: Single prompt",
        AnswerPromptRequest(question="", passages=()),
    ),
    _AnswerPromptUse(
        CiteFirstAnswerPrompt,
        "Answer style: Cite first",
        AnswerPromptRequest(question="", passages=()),
    ),
    _AnswerPromptUse(
        SearchToolAnswerPrompt,
        "Who searches: RAG as a tool",
        SearchToolPromptRequest(question="", max_searches=1),
    ),
    _AnswerPromptUse(
        AgentNavigationPrompt,
        "Just grep, with a graph store",
        NavigationRequest(question="", max_tool_turns=1),
    ),
    _AnswerPromptUse(
        AgentNavigationWithoutGraphPrompt,
        "Just grep, without a graph store",
        NavigationRequest(question="", max_tool_turns=1),
    ),
    _AnswerPromptUse(
        ForcedAnswerPrompt,
        "Just grep, RAG as a tool and table queries, at the cap",
        ForcedAnswerRequest(question="", messages=()),
    ),
)


class PromptLibraryService:
    """The answer approaches: three built in, then the ones the user saved."""

    def __init__(self, *, store: PromptStore) -> None:
        self._store = store

    async def list(self) -> PromptList:
        built_in_entries = [_built_in_entry(approach) for approach in BUILT_IN_APPROACHES]
        saved_entries = [_saved_entry(prompt) for prompt in await self._store.list_all()]
        return PromptList(contract=ANSWER_CONTRACT, prompts=[*built_in_entries, *saved_entries])

    async def detail(self, prompt_id: str) -> PromptDetail:
        entry = await self._entry(prompt_id)
        return PromptDetail(**entry.model_dump(), rendered=rendered_prompts(entry.text))

    async def create(self, write: PromptWrite) -> PromptEntry:
        await self._ensure_name_free(write.name, prompt_id=None)
        now = datetime.now(UTC)
        prompt = SavedPromptRecord(
            prompt_id=f"{SAVED_PROMPT_ID_PREFIX}{uuid4().hex[:SAVED_PROMPT_ID_LENGTH]}",
            name=write.name,
            description=write.description,
            text=write.text,
            created_at=now,
            updated_at=now,
        )
        await self._saved_with_free_name(prompt)
        return _saved_entry(prompt)

    async def update(self, prompt_id: str, write: PromptWrite) -> PromptEntry:
        stored = await self._saved(prompt_id)
        await self._ensure_name_free(write.name, prompt_id=prompt_id)
        prompt = stored.model_copy(
            update={
                "name": write.name,
                "description": write.description,
                "text": write.text,
                "updated_at": datetime.now(UTC),
            }
        )
        await self._saved_with_free_name(prompt)
        return _saved_entry(prompt)

    async def delete(self, prompt_id: str) -> None:
        await self._saved(prompt_id)
        await self._store.delete(prompt_id)

    async def resolve(self, choice: AnswerApproachChoice | None) -> AnswerApproach:
        """The full copy a contender keeps: no choice is Direct, and a missing one is an error."""
        if choice is None:
            return DIRECT_APPROACH
        if choice.source == "built_in":
            built_in = BUILT_IN_APPROACHES_BY_ID.get(choice.approach_id)
            if built_in is None:
                raise UnknownAnswerApproachError(approach_id=choice.approach_id)
            return built_in.as_approach()
        saved = await self._store.find(choice.approach_id)
        if saved is None:
            raise UnknownAnswerApproachError(approach_id=choice.approach_id)
        return AnswerApproach(
            source="saved", approach_id=saved.prompt_id, name=saved.name, text=saved.text
        )

    async def _entry(self, prompt_id: str) -> PromptEntry:
        built_in = BUILT_IN_APPROACHES_BY_ID.get(prompt_id)
        if built_in is not None:
            return _built_in_entry(built_in)
        return _saved_entry(await self._saved(prompt_id))

    async def _saved(self, prompt_id: str) -> SavedPromptRecord:
        if prompt_id in BUILT_IN_APPROACHES_BY_ID:
            raise BuiltInPromptReadOnlyError(prompt_id=prompt_id)
        saved = await self._store.find(prompt_id)
        if saved is None:
            raise PromptNotFoundError(prompt_id=prompt_id)
        return saved

    async def _saved_with_free_name(self, prompt: SavedPromptRecord) -> None:
        """The store refuses a name another save took after the check: the same error."""
        try:
            await self._store.save(prompt)
        except SavedPromptNameTakenError as error:
            raise PromptNameTakenError(name=prompt.name) from error

    async def _ensure_name_free(self, name: str, *, prompt_id: str | None) -> None:
        names_a_built_in = any(
            approach.name.casefold() == name.casefold() for approach in BUILT_IN_APPROACHES
        )
        holder = await self._store.find_by_name(name)
        is_taken = names_a_built_in or (holder is not None and holder.prompt_id != prompt_id)
        if is_taken:
            raise PromptNameTakenError(name=name)


def rendered_prompts(approach_text: str) -> list[RenderedPrompt]:
    rendered: list[RenderedPrompt] = []
    for use in ANSWER_PROMPT_USES:
        prompt = use.prompt_class(approach_text=approach_text)
        rendered.append(
            RenderedPrompt(
                prompt_name=prompt.name,
                used_by=use.used_by,
                instruction=prompt.instruction(use.sample_request),
                version=prompt.version(use.sample_request),
            )
        )
    return rendered


def _built_in_entry(approach: BuiltInApproach) -> PromptEntry:
    return PromptEntry(
        prompt_id=approach.approach_id.value,
        source="built_in",
        name=approach.name,
        description=approach.description,
        text=approach.text,
        updated_at=None,
    )


def _saved_entry(prompt: SavedPromptRecord) -> PromptEntry:
    return PromptEntry(
        prompt_id=prompt.prompt_id,
        source="saved",
        name=prompt.name,
        description=prompt.description,
        text=prompt.text,
        updated_at=prompt.updated_at,
    )
