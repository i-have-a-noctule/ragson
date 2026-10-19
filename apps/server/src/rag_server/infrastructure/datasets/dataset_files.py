from pathlib import Path

from pydantic import ValidationError

from rag_sdk.evaluation.schemas import EvaluationDataset
from rag_server.logging_config import get_logger

DATASET_FILE_SUFFIX = ".json"

logger = get_logger(__name__)


def read_dataset_files(datasets_directory: Path) -> list[EvaluationDataset]:
    if not datasets_directory.is_dir():
        return []
    readable_datasets: list[EvaluationDataset] = []
    for dataset_path in sorted(datasets_directory.glob(f"*{DATASET_FILE_SUFFIX}")):
        try:
            readable_datasets.append(
                EvaluationDataset.model_validate_json(dataset_path.read_text(encoding="utf-8"))
            )
        except (OSError, ValidationError) as error:
            logger.warning(
                "evaluation_dataset_file_skipped", path=str(dataset_path), error=str(error)
            )
    return readable_datasets
