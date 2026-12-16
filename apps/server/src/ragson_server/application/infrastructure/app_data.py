from collections.abc import AsyncGenerator, Awaitable, Callable, Iterable
from contextlib import aclosing
from typing import TypeVar

from ragson_server.application.infrastructure.schemas import AppDataCopyCounts
from ragson_server.infrastructure.app_database.base import AppDatabase

CopiedRecord = TypeVar("CopiedRecord")


async def _copy_stream[CopiedRecord](
    records: AsyncGenerator[CopiedRecord], save: Callable[[CopiedRecord], Awaitable[None]]
) -> int:
    copied_count = 0
    async with aclosing(records):
        async for record in records:
            await save(record)
            copied_count += 1
    return copied_count


async def _copy_all[CopiedRecord](
    records: Iterable[CopiedRecord], save: Callable[[CopiedRecord], Awaitable[None]]
) -> int:
    copied_count = 0
    for record in records:
        await save(record)
        copied_count += 1
    return copied_count


async def copy_app_data(source: AppDatabase, target: AppDatabase) -> AppDataCopyCounts:
    # The vector stores stay when the database changes, so their default indexes follow them.
    await _copy_all(await source.default_indexes.list_all(), target.default_indexes.save)
    return AppDataCopyCounts(
        testsets_copied=await _copy_stream(source.testsets.iter_all(), target.testsets.save),
        experiments_copied=await _copy_stream(
            source.experiments.iter_all(), target.experiments.save
        ),
        prompts_copied=await _copy_all(await source.prompts.list_all(), target.prompts.save),
        evaluators_copied=await _copy_all(
            await source.evaluators.list_all(), target.evaluators.save
        ),
        chunk_contexts_copied=await _copy_stream(
            source.chunk_contexts.iter_all(), target.chunk_contexts.save
        ),
        entity_extractions_copied=await _copy_stream(
            source.entity_graphs.iter_extractions(), target.entity_graphs.save_extraction
        ),
        entity_graphs_copied=await _copy_all(
            await source.entity_graphs.list_graphs(), target.entity_graphs.save_graph
        ),
        judge_prompts_copied=await _copy_all(
            await source.judge_prompts.list_all(), target.judge_prompts.save
        ),
    )
