from fastapi import APIRouter, Depends

from ragson_sdk.evaluation.schemas import JudgeCriterion
from ragson_server.api.evaluators.dependencies import get_judge_prompts
from ragson_server.application.judge_prompts.schemas import JudgePromptEntry, JudgePromptWrite
from ragson_server.application.judge_prompts.service import JudgePromptService
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/evaluators/judge", tags=["evaluators"])
logger = get_logger(__name__)


@router.get("", response_model=list[JudgePromptEntry])
async def list_judge_prompts(
    judge_prompts: JudgePromptService = Depends(get_judge_prompts),
) -> list[JudgePromptEntry]:
    return await judge_prompts.entries()


@router.put("/{criterion}", response_model=JudgePromptEntry)
async def update_judge_prompt(
    criterion: JudgeCriterion,
    write: JudgePromptWrite,
    judge_prompts: JudgePromptService = Depends(get_judge_prompts),
) -> JudgePromptEntry:
    updated = await judge_prompts.save(criterion, write)
    logger.info("judge_prompt_updated", criterion=criterion, is_edited=updated.is_edited)
    return updated


@router.delete("/{criterion}", response_model=JudgePromptEntry)
async def restore_judge_prompt(
    criterion: JudgeCriterion,
    judge_prompts: JudgePromptService = Depends(get_judge_prompts),
) -> JudgePromptEntry:
    restored = await judge_prompts.restore(criterion)
    logger.info("judge_prompt_restored", criterion=criterion)
    return restored
