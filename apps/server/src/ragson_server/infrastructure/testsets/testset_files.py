from pathlib import Path

from pydantic import ValidationError

from ragson_server.infrastructure.testsets.schemas import TestsetFile
from ragson_server.logging_config import get_logger

TESTSET_FILE_SUFFIX = ".json"

logger = get_logger(__name__)


def read_testset_files(testsets_directory: Path) -> list[TestsetFile]:
    if not testsets_directory.is_dir():
        return []
    readable_testset_files: list[TestsetFile] = []
    for testset_path in sorted(testsets_directory.glob(f"*{TESTSET_FILE_SUFFIX}")):
        try:
            readable_testset_files.append(
                TestsetFile.model_validate_json(testset_path.read_text(encoding="utf-8"))
            )
        except (OSError, ValidationError) as error:
            logger.warning("testset_file_skipped", path=str(testset_path), error=str(error))
    return readable_testset_files
