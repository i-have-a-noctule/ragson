from collections.abc import Callable, Iterator
from typing import TypeVar

from rag_server.application.infrastructure.schemas import AppDataCopyCounts
from rag_server.infrastructure.app_database.base import AppDatabase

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
        executions_copied=_copy_all(source.history.iter_all(), target.history.save),
        datasets_copied=_copy_all(source.datasets.iter_all(), target.datasets.save),
        experiments_copied=_copy_all(source.experiments.iter_all(), target.experiments.save),
    )
