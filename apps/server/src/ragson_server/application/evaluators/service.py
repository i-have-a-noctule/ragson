from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Final
from uuid import uuid4

from ragson_sdk.evaluation.built_in_evaluators import BUILT_IN_EVALUATORS, BUILT_IN_EVALUATORS_BY_ID
from ragson_sdk.evaluation.evaluator_prompts import evaluator_version
from ragson_sdk.evaluation.schemas import BuiltInEvaluator, CustomEvaluatorDefinition
from ragson_server.application.evaluators.errors import (
    BuiltInEvaluatorReadOnlyError,
    EvaluatorNameTakenError,
    EvaluatorNotFoundError,
    UnknownEvaluatorError,
)
from ragson_server.application.evaluators.schemas import (
    EvaluatorChoice,
    EvaluatorEntry,
    EvaluatorList,
    EvaluatorVariable,
    EvaluatorWrite,
    StoredEvaluator,
)
from ragson_server.infrastructure.app_database.base import EvaluatorStore
from ragson_server.infrastructure.app_database.errors import SavedEvaluatorNameTakenError
from ragson_server.infrastructure.app_database.schemas import SavedEvaluatorRecord

SAVED_EVALUATOR_ID_PREFIX: Final = "evl_"
SAVED_EVALUATOR_ID_LENGTH: Final = 12
EVALUATOR_VARIABLES: Final[tuple[EvaluatorVariable, ...]] = (
    EvaluatorVariable(name="question", description="The question of the case."),
    EvaluatorVariable(name="answer", description="The answer, without its citations."),
    EvaluatorVariable(
        name="cited_answer",
        description="The answer as the model wrote it, with its [source path] citations.",
    ),
    EvaluatorVariable(
        name="passages",
        description="The passages the answer model read, numbered [1], [2], each with its path.",
    ),
    EvaluatorVariable(
        name="expected_answer", description="The expected answer of the case, when it has one."
    ),
    EvaluatorVariable(name="category", description="The category of the case, when it has one."),
    EvaluatorVariable(
        name="expected_sources",
        description="The expected source paths of the case, one per line, when it has them.",
    ),
)


class EvaluatorLibraryService:
    """The custom evaluators: four built in, then the ones the user saved."""

    def __init__(self, *, store: EvaluatorStore) -> None:
        self._store = store

    async def list(self) -> EvaluatorList:
        built_in_entries = [_built_in_entry(evaluator) for evaluator in BUILT_IN_EVALUATORS]
        saved_entries = [_saved_entry(evaluator) for evaluator in await self._store.list_all()]
        return EvaluatorList(
            variables=list(EVALUATOR_VARIABLES), evaluators=[*built_in_entries, *saved_entries]
        )

    async def detail(self, evaluator_id: str) -> EvaluatorEntry:
        built_in = BUILT_IN_EVALUATORS_BY_ID.get(evaluator_id)
        if built_in is not None:
            return _built_in_entry(built_in)
        return _saved_entry(await self._saved(evaluator_id))

    async def create(self, write: EvaluatorWrite) -> EvaluatorEntry:
        await self._ensure_name_free(write.name, evaluator_id=None)
        now = datetime.now(UTC)
        evaluator = SavedEvaluatorRecord(
            evaluator_id=f"{SAVED_EVALUATOR_ID_PREFIX}{uuid4().hex[:SAVED_EVALUATOR_ID_LENGTH]}",
            name=write.name,
            description=write.description,
            instruction=write.instruction,
            pass_criterion=write.pass_criterion,
            fail_criterion=write.fail_criterion,
            created_at=now,
            updated_at=now,
        )
        await self._saved_with_free_name(evaluator)
        return _saved_entry(evaluator)

    async def update(self, evaluator_id: str, write: EvaluatorWrite) -> EvaluatorEntry:
        stored = await self._saved(evaluator_id)
        await self._ensure_name_free(write.name, evaluator_id=evaluator_id)
        evaluator = stored.model_copy(
            update={
                "name": write.name,
                "description": write.description,
                "instruction": write.instruction,
                "pass_criterion": write.pass_criterion,
                "fail_criterion": write.fail_criterion,
                "updated_at": datetime.now(UTC),
            }
        )
        await self._saved_with_free_name(evaluator)
        return _saved_entry(evaluator)

    async def delete(self, evaluator_id: str) -> None:
        await self._saved(evaluator_id)
        await self._store.delete(evaluator_id)

    async def resolve(
        self, choices: Sequence[EvaluatorChoice], *, kept: Sequence[StoredEvaluator] = ()
    ) -> tuple[StoredEvaluator, ...]:
        """The full copies an experiment keeps; a missing evaluator is an error.

        A choice the experiment already holds keeps its stored copy, so a re-score never
        swaps an edited or deleted evaluator in behind the same score column.
        """
        kept_by_choice = {
            (evaluator.source, evaluator.evaluator_id): evaluator for evaluator in kept
        }
        return tuple(
            [
                kept_by_choice.get((choice.source, choice.evaluator_id))
                or await self._resolved(choice)
                for choice in choices
            ]
        )

    async def _resolved(self, choice: EvaluatorChoice) -> StoredEvaluator:
        if choice.source == "built_in":
            built_in = BUILT_IN_EVALUATORS_BY_ID.get(choice.evaluator_id)
            if built_in is None:
                raise UnknownEvaluatorError(evaluator_id=choice.evaluator_id)
            return _stored_copy(_built_in_entry(built_in))
        saved = await self._store.find(choice.evaluator_id)
        if saved is None:
            raise UnknownEvaluatorError(evaluator_id=choice.evaluator_id)
        return _stored_copy(_saved_entry(saved))

    async def _saved(self, evaluator_id: str) -> SavedEvaluatorRecord:
        if evaluator_id in BUILT_IN_EVALUATORS_BY_ID:
            raise BuiltInEvaluatorReadOnlyError(evaluator_id=evaluator_id)
        saved = await self._store.find(evaluator_id)
        if saved is None:
            raise EvaluatorNotFoundError(evaluator_id=evaluator_id)
        return saved

    async def _saved_with_free_name(self, evaluator: SavedEvaluatorRecord) -> None:
        """The store refuses a name another save took after the check: the same error."""
        try:
            await self._store.save(evaluator)
        except SavedEvaluatorNameTakenError as error:
            raise EvaluatorNameTakenError(name=evaluator.name) from error

    async def _ensure_name_free(self, name: str, *, evaluator_id: str | None) -> None:
        names_a_built_in = any(
            evaluator.name.casefold() == name.casefold() for evaluator in BUILT_IN_EVALUATORS
        )
        holder = await self._store.find_by_name(name)
        is_taken = names_a_built_in or (holder is not None and holder.evaluator_id != evaluator_id)
        if is_taken:
            raise EvaluatorNameTakenError(name=name)


def _saved_definition(evaluator: SavedEvaluatorRecord) -> CustomEvaluatorDefinition:
    return CustomEvaluatorDefinition(
        evaluator_id=evaluator.evaluator_id,
        name=evaluator.name,
        instruction=evaluator.instruction,
        pass_criterion=evaluator.pass_criterion,
        fail_criterion=evaluator.fail_criterion,
    )


def _built_in_entry(evaluator: BuiltInEvaluator) -> EvaluatorEntry:
    return EvaluatorEntry(
        evaluator_id=evaluator.evaluator_id,
        source="built_in",
        name=evaluator.name,
        description=evaluator.description,
        instruction=evaluator.instruction,
        pass_criterion=evaluator.pass_criterion,
        fail_criterion=evaluator.fail_criterion,
        version=evaluator_version(evaluator.as_definition()),
        updated_at=None,
    )


def _saved_entry(evaluator: SavedEvaluatorRecord) -> EvaluatorEntry:
    return EvaluatorEntry(
        evaluator_id=evaluator.evaluator_id,
        source="saved",
        name=evaluator.name,
        description=evaluator.description,
        instruction=evaluator.instruction,
        pass_criterion=evaluator.pass_criterion,
        fail_criterion=evaluator.fail_criterion,
        version=evaluator_version(_saved_definition(evaluator)),
        updated_at=evaluator.updated_at,
    )


def _stored_copy(entry: EvaluatorEntry) -> StoredEvaluator:
    return StoredEvaluator(
        source=entry.source,
        evaluator_id=entry.evaluator_id,
        name=entry.name,
        description=entry.description,
        instruction=entry.instruction,
        pass_criterion=entry.pass_criterion,
        fail_criterion=entry.fail_criterion,
        version=entry.version,
    )
