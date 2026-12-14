from datetime import UTC, datetime

from ragson_sdk.evaluation.evaluators.decision_answer_judge import (
    JUDGE_QUESTIONS,
    default_judge_prompt,
)
from ragson_sdk.evaluation.schemas import JudgeCriterion, JudgePrompt
from ragson_server.application.judge_prompts.schemas import JudgePromptEntry, JudgePromptWrite
from ragson_server.infrastructure.app_database.base import JudgePromptStore
from ragson_server.infrastructure.app_database.schemas import SavedJudgePromptRecord


class JudgePromptService:
    """The prompt of each judge criterion: the default, or the edit the user saved."""

    def __init__(self, *, store: JudgePromptStore) -> None:
        self._store = store

    async def entries(self) -> list[JudgePromptEntry]:
        saved_by_criterion = {
            saved.prompt.criterion: saved for saved in await self._store.list_all()
        }
        return [
            _entry(default_judge_prompt(criterion), saved_by_criterion.get(criterion))
            for criterion in JUDGE_QUESTIONS
        ]

    async def save(self, criterion: JudgeCriterion, write: JudgePromptWrite) -> JudgePromptEntry:
        prompt = JudgePrompt(
            criterion=criterion,
            instructions=write.instructions,
            pass_criterion=write.pass_criterion,
            fail_criterion=write.fail_criterion,
        )
        default = default_judge_prompt(criterion)
        if prompt == default:
            return await self.restore(criterion)
        saved = SavedJudgePromptRecord(prompt=prompt, updated_at=datetime.now(UTC))
        await self._store.save(saved)
        return _entry(default, saved)

    async def restore(self, criterion: JudgeCriterion) -> JudgePromptEntry:
        await self._store.delete(criterion)
        return _entry(default_judge_prompt(criterion), None)

    async def edited(self) -> tuple[JudgePrompt, ...]:
        prompts_by_criterion = {
            saved.prompt.criterion: saved.prompt for saved in await self._store.list_all()
        }
        return tuple(
            prompts_by_criterion[criterion]
            for criterion in JUDGE_QUESTIONS
            if criterion in prompts_by_criterion
        )


def _entry(default: JudgePrompt, saved: SavedJudgePromptRecord | None) -> JudgePromptEntry:
    current = default if saved is None else saved.prompt
    return JudgePromptEntry(
        criterion=current.criterion,
        instructions=current.instructions,
        pass_criterion=current.pass_criterion,
        fail_criterion=current.fail_criterion,
        default=default,
        is_edited=saved is not None,
        updated_at=None if saved is None else saved.updated_at,
    )
