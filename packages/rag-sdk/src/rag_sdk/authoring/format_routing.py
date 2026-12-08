import posixpath

from rag_sdk.authoring.asset_writer import INDEX_FILE_NAME
from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.bundle_assembly import (
    DOCUMENT_NOUN,
    bundle_log,
    count_phrase,
    relative_link,
)
from rag_sdk.authoring.errors import NoConvertibleDocumentsError
from rag_sdk.authoring.schemas import (
    PROFILING_TABLES_STEP,
    BundleLayout,
    ComposedBundle,
    ComposedConcept,
    ComposedIndex,
    ComposedIndexEntry,
    ComposedLogEntry,
    CompositionRequest,
    CompositionResult,
    FormatRoutedComposition,
    TableAuthoringRequest,
    TableAuthoringResult,
)
from rag_sdk.authoring.slugs import unique_slugs
from rag_sdk.authoring.table_authors.base import TableAuthor
from rag_sdk.authoring.table_profiles import TABLES_FOLDER
from rag_sdk.conversion.formats import format_family_of
from rag_sdk.conversion.schemas import ConversionResult, ConversionStatus, FormatFamily
from rag_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from rag_sdk.tables.schemas import StoredTable

ROOT_DIRECTORY = ""
TABLES_INDEX_TITLE = "Tables"
TABLES_INDEX_INTRO = "One profile for each table. Each profile names the table id for SQL."
TABLES_ONLY_LAYOUT: BundleLayout = "table_profiles"
TABLE_NOUN = "table"
TABLES_FOLDER_COUNT = 1


def _is_tabular(conversion: ConversionResult) -> bool:
    return format_family_of(conversion.document.format) is FormatFamily.TABULAR


def _tables_phrase(tables: tuple[StoredTable, ...]) -> str:
    source_files = {table.source_file for table in tables}
    table_count = count_phrase(len(tables), TABLE_NOUN)
    return f"{table_count} from {count_phrase(len(source_files), DOCUMENT_NOUN)}"


def _kept_as_text(
    tabular_documents: tuple[ConversionResult, ...], tables: tuple[StoredTable, ...]
) -> tuple[str, ...]:
    stored_files = {table.source_file for table in tables}
    return tuple(
        conversion.document.file_name
        for conversion in tabular_documents
        if conversion.status is ConversionStatus.CONVERTED
        and conversion.document.file_name not in stored_files
    )


def _with_tables_in_intro(
    bundle: ComposedBundle, tables: tuple[StoredTable, ...]
) -> ComposedBundle:
    indexes = tuple(
        index.model_copy(
            update={"body_intro": f"{index.body_intro} It also holds {_tables_phrase(tables)}."}
        )
        if index.directory == ROOT_DIRECTORY
        else index
        for index in bundle.indexes
    )
    return bundle.model_copy(update={"indexes": indexes})


def _has_convertible_document(documents: tuple[ConversionResult, ...]) -> bool:
    return any(conversion.status is ConversionStatus.CONVERTED for conversion in documents)


def _top_level_names(bundle: ComposedBundle) -> set[str]:
    concept_folders = {concept.path.split("/", 1)[0] for concept in bundle.concepts}
    index_folders = {index.directory.split("/", 1)[0] for index in bundle.indexes}
    return (concept_folders | index_folders) - {ROOT_DIRECTORY}


def _relocated(concept: ComposedConcept, folder: str) -> ComposedConcept:
    return concept.model_copy(
        update={"path": posixpath.join(folder, posixpath.basename(concept.path))}
    )


def _tables_index(folder: str, concepts: tuple[ComposedConcept, ...]) -> ComposedIndex:
    index_path = posixpath.join(folder, INDEX_FILE_NAME)
    return ComposedIndex(
        directory=folder,
        title=TABLES_INDEX_TITLE,
        body_intro=TABLES_INDEX_INTRO,
        entries=tuple(
            ComposedIndexEntry(
                title=concept.title,
                link=relative_link(index_path, concept.path),
                description=concept.description,
            )
            for concept in concepts
        ),
    )


def _with_tables_entry(index: ComposedIndex, folder: str) -> ComposedIndex:
    tables_entry = ComposedIndexEntry(
        title=TABLES_INDEX_TITLE,
        link=posixpath.join(folder, INDEX_FILE_NAME),
        description=TABLES_INDEX_INTRO,
    )
    return index.model_copy(update={"entries": (*index.entries, tables_entry)})


def _with_tables_log(
    log: tuple[ComposedLogEntry, ...], tables: TableAuthoringResult
) -> tuple[ComposedLogEntry, ...]:
    if not log:
        return log
    todays_entry, *earlier_entries = log
    generated_line, *other_lines = todays_entry.lines
    tables_line = f"Profiled {len(tables.tables)} tables for SQL queries."
    todays_lines = (generated_line, tables_line, *other_lines)
    return (todays_entry.model_copy(update={"lines": todays_lines}), *earlier_entries)


def _with_table_concepts(bundle: ComposedBundle, tables: TableAuthoringResult) -> ComposedBundle:
    if not tables.concepts:
        return bundle
    folder = unique_slugs([TABLES_FOLDER], reserved=_top_level_names(bundle))[0]
    concepts = tuple(_relocated(concept, folder) for concept in tables.concepts)
    indexes = tuple(
        _with_tables_entry(index, folder) if index.directory == ROOT_DIRECTORY else index
        for index in bundle.indexes
    )
    return bundle.model_copy(
        update={
            "concepts": (*bundle.concepts, *concepts),
            "indexes": (*indexes, _tables_index(folder, concepts)),
            "log": _with_tables_log(bundle.log, tables),
        }
    )


def _empty_composition(
    request: CompositionRequest, composer: BundleComposer, tables: tuple[StoredTable, ...]
) -> CompositionResult:
    return CompositionResult(
        bundle=ComposedBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            concepts=(),
            indexes=(
                ComposedIndex(
                    directory=ROOT_DIRECTORY,
                    title=request.title,
                    body_intro=f"Knowledge base of {_tables_phrase(tables)}.",
                    entries=(),
                ),
            ),
            log=bundle_log(
                request, composer=composer.name, converted_documents=0, layout=TABLES_ONLY_LAYOUT
            ),
        ),
        composer=composer.name,
        layout=TABLES_ONLY_LAYOUT,
        units=0,
        folders=0,
        merged_duplicates=0,
    )


class FormatRoutedAuthoring:
    def __init__(self, *, composer: BundleComposer, table_author: TableAuthor) -> None:
        self._composer = composer
        self._table_author = table_author

    def compose(
        self, request: CompositionRequest, *, progress: ProgressListener = ignore_progress
    ) -> FormatRoutedComposition:
        tabular_documents = tuple(
            conversion for conversion in request.documents if _is_tabular(conversion)
        )
        if not self._table_author.extracts_tables or not tabular_documents:
            return FormatRoutedComposition(
                composition=self._composer.compose(request, progress=progress)
            )
        tables = self._author_tables(self._table_author, request, tabular_documents, progress)
        prose_documents = (
            *(conversion for conversion in request.documents if not _is_tabular(conversion)),
            *tables.prose_remainders,
        )
        prose_request = request.model_copy(update={"documents": prose_documents})
        if _has_convertible_document(prose_documents):
            composed = self._composer.compose(prose_request, progress=progress)
            composition = (
                composed.model_copy(
                    update={"bundle": _with_tables_in_intro(composed.bundle, tables.tables)}
                )
                if tables.tables
                else composed
            )
        elif tables.concepts:
            composition = _empty_composition(prose_request, self._composer, tables.tables)
        else:
            raise NoConvertibleDocumentsError(knowledge_base_id=request.knowledge_base_id)
        merged_composition = composition.model_copy(
            update={
                "bundle": _with_table_concepts(composition.bundle, tables),
                "units": composition.units + len(tables.concepts),
                "folders": composition.folders + (TABLES_FOLDER_COUNT if tables.concepts else 0),
                "usage": composition.usage.plus(tables.usage),
            }
        )
        return FormatRoutedComposition(
            composition=merged_composition,
            tables=tables.tables,
            tables_kept_as_text=_kept_as_text(tabular_documents, tables.tables),
        )

    def _author_tables(
        self,
        table_author: TableAuthor,
        request: CompositionRequest,
        tabular_documents: tuple[ConversionResult, ...],
        progress: ProgressListener,
    ) -> TableAuthoringResult:
        document_count = len(tabular_documents)
        progress(ProgressUpdate(step=PROFILING_TABLES_STEP, done=0, total=document_count))
        tables = table_author.author(
            TableAuthoringRequest(
                knowledge_base_id=request.knowledge_base_id, documents=tabular_documents
            )
        )
        progress(
            ProgressUpdate(step=PROFILING_TABLES_STEP, done=document_count, total=document_count)
        )
        return tables
