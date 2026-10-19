from pathlib import Path

from rag_server.infrastructure.app_database.base import AppDatabase, EvaluationDatasetStore
from rag_server.infrastructure.datasets.dataset_files import read_dataset_files


def seed_evaluation_datasets(store: EvaluationDatasetStore, datasets_directory: Path) -> int:
    stored_datasets = {dataset.dataset_id: dataset for dataset in store.iter_all()}
    new_or_changed_datasets = [
        dataset
        for dataset in read_dataset_files(datasets_directory)
        if stored_datasets.get(dataset.dataset_id) != dataset
    ]
    for dataset in new_or_changed_datasets:
        store.save(dataset)
    return len(new_or_changed_datasets)


def copy_app_data(source: AppDatabase, target: AppDatabase) -> tuple[int, int]:
    executions_copied = 0
    for execution in source.history.iter_all():
        target.history.save(execution)
        executions_copied += 1
    datasets_copied = 0
    for dataset in source.datasets.iter_all():
        target.datasets.save(dataset)
        datasets_copied += 1
    return executions_copied, datasets_copied
