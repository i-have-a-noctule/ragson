from collections.abc import Callable, Iterator
from typing import TypeVar

from ragson_server.application.infrastructure.schemas import AppDataCopyCounts
from ragson_server.infrastructure.app_database.base import AppDatabase

CopiedRecord = TypeVar("CopiedRecord")


def _copy_all[CopiedRecord](
    records: Iterator[CopiedRecord], save: Callable[[CopiedRecord], None]
) -> int:
    copied_count = 0
    for record in records:
        save(record)
        copied_count += 1
    return copied_count


def copy_app_data(source: AppDatabase, target: AppDatabase) -> AppDataCopyCounts:
    return AppDataCopyCounts(
        testsets_copied=_copy_all(source.testsets.iter_all(), target.testsets.save),
        experiments_copied=_copy_all(source.experiments.iter_all(), target.experiments.save),
        prompts_copied=_copy_all(iter(source.prompts.list_all()), target.prompts.save),
        evaluators_copied=_copy_all(iter(source.evaluators.list_all()), target.evaluators.save),
        chunk_contexts_copied=_copy_all(
            source.chunk_contexts.iter_all(), target.chunk_contexts.save
        ),
        judge_prompts_copied=_copy_all(
            iter(source.judge_prompts.list_all()), target.judge_prompts.save
        ),
    )
