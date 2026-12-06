import posixpath

from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.bundle_assembly import bundle_log, relative_link
from rag_sdk.authoring.errors import NoConvertibleDocumentsError
from rag_sdk.authoring.okf_writer import INDEX_FILE_NAME
from rag_sdk.authoring.schemas import (
    PROFILING_TABLES_STEP,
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
from rag_sdk.authoring.table_profiles import TABLES_FOLDER, TableProfileAuthor
from rag_sdk.conversion.formats import format_family_of
from rag_sdk.conversion.schemas import ConversionResult, ConversionStatus, FormatFamily
from rag_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress

ROOT_DIRECTORY = ""
TABLES_INDEX_TITLE = "Tables"
TABLES_INDEX_INTRO = "One profile for each table. Each profile names the table id for SQL."
EMPTY_PROSE_LAYOUT = "heading_tree"
TABLES_FOLDER_COUNT = 1


def _is_tabular(conversion: ConversionResult) -> bool:
    return format_family_of(conversion.document.format) is FormatFamily.TABULAR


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


def _empty_composition(request: CompositionRequest, composer: BundleComposer) -> CompositionResult:
    return CompositionResult(
        bundle=ComposedBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            concepts=(),
            indexes=(
                ComposedIndex(
                    directory=ROOT_DIRECTORY,
                    title=request.title,
                    body_intro=f"Knowledge base generated from {len(request.documents)} documents.",
                    entries=(),
                ),
            ),
            log=bundle_log(
                request, composer=composer.name, converted_documents=0, layout=EMPTY_PROSE_LAYOUT
            ),
        ),
        composer=composer.name,
        layout=EMPTY_PROSE_LAYOUT,
        units=0,
        folders=0,
        merged_duplicates=0,
    )


class FormatRoutedAuthoring:
    def __init__(
        self, *, composer: BundleComposer, table_author: TableProfileAuthor | None
    ) -> None:
        self._composer = composer
        self._table_author = table_author

    def compose(
        self, request: CompositionRequest, *, progress: ProgressListener = ignore_progress
    ) -> FormatRoutedComposition:
        tabular_documents = tuple(
            conversion for conversion in request.documents if _is_tabular(conversion)
        )
        if self._table_author is None or not tabular_documents:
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
            composition = self._composer.compose(prose_request, progress=progress)
        elif tables.concepts:
            composition = _empty_composition(prose_request, self._composer)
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
        return FormatRoutedComposition(composition=merged_composition, tables=tables.tables)

    def _author_tables(
        self,
        table_author: TableProfileAuthor,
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
