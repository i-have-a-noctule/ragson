from pathlib import Path

from pydantic import ValidationError

from rag_server.infrastructure.datasets.schemas import DatasetFile
from rag_server.logging_config import get_logger

DATASET_FILE_SUFFIX = ".json"

logger = get_logger(__name__)


def read_dataset_files(datasets_directory: Path) -> list[DatasetFile]:
    if not datasets_directory.is_dir():
        return []
    readable_dataset_files: list[DatasetFile] = []
    for dataset_path in sorted(datasets_directory.glob(f"*{DATASET_FILE_SUFFIX}")):
        try:
            readable_dataset_files.append(
                DatasetFile.model_validate_json(dataset_path.read_text(encoding="utf-8"))
            )
        except (OSError, ValidationError) as error:
            logger.warning("dataset_file_skipped", path=str(dataset_path), error=str(error))
    return readable_dataset_files
