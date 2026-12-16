from collections.abc import Callable
from pathlib import Path

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import TABULAR_FORMATS, detect_document_format
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from ragson_sdk.knowledge.assets import metadata_path_of, parse_path_of, read_parse
from ragson_sdk.knowledge.okf_loader import claimed_asset_paths
from ragson_sdk.tables.extraction import tables_of_parse
from ragson_sdk.tables.schemas import StoredTable
from ragson_sdk.tables.writing import write_tables
from ragson_server.application.knowledge_base_drafts.parse_cache import (
    assets_without_parse,
    ensure_parses,
)
from ragson_server.config import Settings
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INDEX_BUILD_STEP_CONVERTING = "converting"
INDEX_BUILD_STEP_PROFILING_TABLES = "profiling_tables"
TABLES_DATABASE_SUFFIX = ".sqlite3"
STAGED_SUFFIX = ".tmp"
TEXT_ENCODING = "utf-8"
SINGLE_STEP_TOTAL = 1


def _is_tabular(asset_path: str) -> bool:
    try:
        return detect_document_format(asset_path) in TABULAR_FORMATS
    except UnsupportedDocumentFormatError:
        return False


def tabular_asset_paths(bundle_root: Path) -> list[str]:
    return sorted(path for path in claimed_asset_paths(bundle_root) if _is_tabular(path))


def _modified_at(path: Path) -> float:
    return path.stat().st_mtime if path.is_file() else 0.0


def _are_current(bundle_root: Path, database: Path, asset_paths: list[str]) -> bool:
    if not database.is_file():
        return False
    newest_source = max(
        (
            _modified_at(bundle_root / source)
            for asset_path in asset_paths
            for source in (parse_path_of(asset_path), metadata_path_of(asset_path))
        ),
        default=0.0,
    )
    return _modified_at(database) >= newest_source


def write_knowledge_base_tables(bundle_root: Path, database: Path) -> int:
    """Rewrite the SQL tables of every spreadsheet of the knowledge base from its parse."""
    tables: list[StoredTable] = []
    for asset_path in tabular_asset_paths(bundle_root):
        parse = read_parse(bundle_root, asset_path).decode(TEXT_ENCODING, errors="replace")
        tables.extend(tables_of_parse(parse, asset_path).tables)
    staged = database.with_name(f"{database.name}{STAGED_SUFFIX}")
    staged.unlink(missing_ok=True)
    if not tables:
        database.unlink(missing_ok=True)
        return 0
    write_tables(staged, tables)
    staged.replace(database)
    return len(tables)


def knowledge_base_tables_path(settings: Settings, knowledge_base_id: str) -> Path:
    return settings.index_tables_directory / f"{knowledge_base_id}{TABLES_DATABASE_SUFFIX}"


class KnowledgeBaseTables:
    """The SQL tables of the spreadsheets of a knowledge base: index data, kept outside it."""

    def __init__(
        self, *, settings: Settings, converter_of: Callable[[], DocumentConverter]
    ) -> None:
        self._settings = settings
        self._converter_of = converter_of

    def database_path(self, knowledge_base_id: str) -> Path:
        return knowledge_base_tables_path(self._settings, knowledge_base_id)

    def remove(self, knowledge_base_id: str) -> None:
        self.database_path(knowledge_base_id).unlink(missing_ok=True)

    async def prepare(
        self, knowledge_base_id: str, progress: ProgressListener = ignore_progress
    ) -> int:
        """Parse the originals that have no parse, then rewrite the tables when a parse changed."""
        bundle_root = self._settings.knowledge_bases_directory / knowledge_base_id
        missing_parses = await run_blocking(
            BlockingPool.FILES_AND_CPU, assets_without_parse, bundle_root
        )
        if missing_parses:
            progress(
                ProgressUpdate(step=INDEX_BUILD_STEP_CONVERTING, done=0, total=SINGLE_STEP_TOTAL)
            )
            await ensure_parses(bundle_root, self._converter_of())
        return await run_blocking(
            BlockingPool.LONG_JOB, self._rewrite_changed_tables, knowledge_base_id, progress
        )

    def _rewrite_changed_tables(self, knowledge_base_id: str, progress: ProgressListener) -> int:
        bundle_root = self._settings.knowledge_bases_directory / knowledge_base_id
        asset_paths = tabular_asset_paths(bundle_root)
        database = self.database_path(knowledge_base_id)
        if not asset_paths:
            self.remove(knowledge_base_id)
            return 0
        if _are_current(bundle_root, database, asset_paths):
            return 0
        progress(
            ProgressUpdate(step=INDEX_BUILD_STEP_PROFILING_TABLES, done=0, total=SINGLE_STEP_TOTAL)
        )
        database.parent.mkdir(parents=True, exist_ok=True)
        table_count = write_knowledge_base_tables(bundle_root, database)
        progress(
            ProgressUpdate(
                step=INDEX_BUILD_STEP_PROFILING_TABLES,
                done=SINGLE_STEP_TOTAL,
                total=SINGLE_STEP_TOTAL,
            )
        )
        logger.info(
            "knowledge_base_tables_written", knowledge_base_id=knowledge_base_id, tables=table_count
        )
        return table_count
