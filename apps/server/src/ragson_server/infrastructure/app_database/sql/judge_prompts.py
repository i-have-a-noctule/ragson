from collections.abc import Sequence
from datetime import datetime
from typing import override

from sqlalchemy import RowMapping, delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.evaluation.schemas import JudgeCriterion, JudgePrompt
from ragson_server.infrastructure.app_database.base import JudgePromptStore
from ragson_server.infrastructure.app_database.schemas import SavedJudgePromptRecord
from ragson_server.infrastructure.app_database.sql.tables import JUDGE_PROMPTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlJudgePromptStore(JudgePromptStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _save(self, judge_prompt: SavedJudgePromptRecord) -> None:
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, JUDGE_PROMPTS, [_row_of(judge_prompt)])

    @override
    async def _list_all(self) -> Sequence[SavedJudgePromptRecord]:
        async with self._engine.connect() as connection:
            rows = (await connection.execute(select(JUDGE_PROMPTS))).mappings().all()
        return [_record_of(row) for row in rows]

    @override
    async def _delete(self, criterion: JudgeCriterion) -> None:
        async with self._engine.begin() as connection:
            await connection.execute(
                delete(JUDGE_PROMPTS).where(JUDGE_PROMPTS.c.criterion == criterion)
            )


def _row_of(judge_prompt: SavedJudgePromptRecord) -> JsonObject:
    return {
        **judge_prompt.prompt.model_dump(),
        "updated_at": judge_prompt.updated_at.isoformat(),
    }


def _record_of(row: RowMapping) -> SavedJudgePromptRecord:
    return SavedJudgePromptRecord(
        prompt=JudgePrompt(
            criterion=row["criterion"],
            instructions=row["instructions"],
            pass_criterion=row["pass_criterion"],
            fail_criterion=row["fail_criterion"],
        ),
        updated_at=datetime.fromisoformat(row["updated_at"]),
    )
