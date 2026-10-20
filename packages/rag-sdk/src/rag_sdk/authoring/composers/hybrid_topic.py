import posixpath
import re
from collections.abc import Sequence
from functools import partial

from typing_extensions import override

from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.block_rendering import render_blocks
from rag_sdk.authoring.clustering import TopicClusterer
from rag_sdk.authoring.concept_typing import concept_type_of
from rag_sdk.authoring.descriptions import describe_unit
from rag_sdk.authoring.errors import CompositionTooLargeError, NoConvertibleDocumentsError
from rag_sdk.authoring.folder_layouts import (
    TopicFolderPlanner,
    folder_count,
    heading_tree_root_folder,
)
from rag_sdk.authoring.okf_writer import INDEX_FILE_NAME
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    BundleLayout,
    ComposedBundle,
    ComposedConcept,
    ComposedIndex,
    ComposedIndexEntry,
    ComposedLogEntry,
    CompositionRequest,
    CompositionResult,
    HybridTopicComposerConfig,
    KnowledgeUnit,
    SourceCitation,
    TopicClusteringRequest,
    TopicClusteringResult,
    TopicDocument,
    TopicFolder,
)
from rag_sdk.authoring.segmentation import qualify_titles, segment_document
from rag_sdk.authoring.slugs import unique_slugs
from rag_sdk.conversion.schemas import (
    LIMITATION_MESSAGES,
    ConversionResult,
    ConversionStatus,
)
from rag_sdk.tracing.base import TracingRuntime

MAX_UNITS = 2000
MINIMUM_TOPIC_CLUSTERS = 2
RESERVED_CONCEPT_SLUGS = frozenset({"index", "log"})
UPLOAD_RESOURCE_SCHEME = "upload://"
HEADING_PATH_SEPARATOR = " \u203a "
LOCAL_MARKDOWN_LINK = re.compile(
    r"(?<!!)\[([^\]]*)\]\((?![a-z][a-z0-9+.-]*:)([^)\s]*\.md)(#[^)]*)?\)"
)
FAILED_CONVERSION_REASON = "could not be converted"


def _without_local_markdown_links(markdown: str) -> str:
    return LOCAL_MARKDOWN_LINK.sub(r"\1", markdown)


def _topic_document(unit: KnowledgeUnit) -> TopicDocument:
    return TopicDocument(key=unit.key, title=unit.title, text=render_blocks(unit.blocks))


def _citations(
    knowledge_base_id: str, documents: Sequence[ConversionResult]
) -> dict[str, SourceCitation]:
    return {
        conversion.document.sha256: SourceCitation(
            id=f"src-{position}",
            resource=f"{UPLOAD_RESOURCE_SCHEME}{knowledge_base_id}/{conversion.document.file_name}",
            title=conversion.document.file_name,
        )
        for position, conversion in enumerate(documents, start=1)
    }


def _is_duplicate_pair(
    first: KnowledgeUnit, second: KnowledgeUnit, similarity: float, threshold: float
) -> bool:
    return similarity >= threshold and first.document.sha256 != second.document.sha256


def _kept_and_dropped(
    first_index: int, second_index: int, units: Sequence[KnowledgeUnit]
) -> tuple[int, int]:
    first, second = units[first_index], units[second_index]
    first_is_kept = (first.characters, second.key) >= (second.characters, first.key)
    return (first_index, second_index) if first_is_kept else (second_index, first_index)


def _merge_duplicates(
    units: Sequence[KnowledgeUnit],
    similarities: Sequence[Sequence[float]],
    threshold: float,
) -> tuple[list[int], dict[int, list[str]]]:
    source_documents = {index: [unit.document.sha256] for index, unit in enumerate(units)}
    dropped: set[int] = set()
    for first_index in range(len(units)):
        for second_index in range(first_index + 1, len(units)):
            both_alive = first_index not in dropped and second_index not in dropped
            if not both_alive or not _is_duplicate_pair(
                units[first_index],
                units[second_index],
                similarities[first_index][second_index],
                threshold,
            ):
                continue
            kept, removed = _kept_and_dropped(first_index, second_index, units)
            dropped.add(removed)
            for document in source_documents[removed]:
                if document not in source_documents[kept]:
                    source_documents[kept].append(document)
    surviving = [index for index in range(len(units)) if index not in dropped]
    return surviving, {index: source_documents[index] for index in surviving}


def _concept_paths(folder: TopicFolder, units: Sequence[KnowledgeUnit]) -> dict[int, str]:
    slugs = unique_slugs(
        [units[index].title for index in folder.unit_indices], reserved=RESERVED_CONCEPT_SLUGS
    )
    paths = {
        index: posixpath.join(folder.path, f"{slug}.md")
        for index, slug in zip(folder.unit_indices, slugs, strict=True)
    }
    for subfolder in folder.subfolders:
        paths.update(_concept_paths(subfolder, units))
    return paths


def _relative_link(from_path: str, to_path: str) -> str:
    return posixpath.relpath(to_path, posixpath.dirname(from_path) or ".")


def _skip_reason(conversion: ConversionResult) -> str:
    if conversion.limitation is not None:
        return LIMITATION_MESSAGES[conversion.limitation]
    return conversion.error or FAILED_CONVERSION_REASON


class HybridTopicComposer(BundleComposer):
    name = BundleComposerName.HYBRID_TOPIC

    def __init__(
        self,
        *,
        clusterer: TopicClusterer,
        config: HybridTopicComposerConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._clusterer = clusterer
        self._config = config or HybridTopicComposerConfig()

    @override
    def _compose(self, request: CompositionRequest) -> CompositionResult:
        converted = [
            conversion
            for conversion in request.documents
            if conversion.status is ConversionStatus.CONVERTED
        ]
        units = qualify_titles(
            [
                unit
                for conversion in converted
                for unit in segment_document(conversion, self._config)
            ]
        )
        if not units:
            raise NoConvertibleDocumentsError(knowledge_base_id=request.knowledge_base_id)
        if len(units) > MAX_UNITS:
            raise CompositionTooLargeError(units=len(units), limit=MAX_UNITS)
        clustering = self._cluster(units, self._config.cluster_distance_threshold)
        surviving, source_documents = _merge_duplicates(
            units, clustering.similarities, self._config.duplicate_similarity
        )
        layout = self._layout(surviving, clustering)
        root_folder = self._root_folder(request, converted, units, surviving, clustering, layout)
        concept_paths = _concept_paths(root_folder, units)
        citations = _citations(request.knowledge_base_id, converted)
        concepts = tuple(
            self._concept(
                index,
                units=units,
                concept_paths=concept_paths,
                sources=[citations[document] for document in source_documents[index]],
                similarities=clustering.similarities,
                document_terms=clustering.document_terms,
            )
            for index in sorted(concept_paths, key=concept_paths.__getitem__)
        )
        descriptions_by_path = {concept.path: concept.description for concept in concepts}
        bundle = ComposedBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            concepts=concepts,
            indexes=self._indexes(root_folder, units, concept_paths, descriptions_by_path),
            log=self._log(request, len(converted), layout),
        )
        return CompositionResult(
            bundle=bundle,
            composer=self.name,
            layout=layout,
            units=len(surviving),
            folders=folder_count(root_folder),
            merged_duplicates=len(units) - len(surviving),
        )

    def _cluster(
        self, units: Sequence[KnowledgeUnit], distance_threshold: float
    ) -> TopicClusteringResult:
        return self._clusterer.cluster(
            TopicClusteringRequest(
                documents=tuple(_topic_document(unit) for unit in units),
                distance_threshold=distance_threshold,
                top_terms=max(self._config.folder_name_terms, self._config.tags_per_concept),
            )
        )

    def _cluster_subset(
        self, units: Sequence[KnowledgeUnit], subset: Sequence[int], distance_threshold: float
    ) -> TopicClusteringResult:
        return self._cluster([units[index] for index in subset], distance_threshold)

    def _layout(self, surviving: Sequence[int], clustering: TopicClusteringResult) -> BundleLayout:
        surviving_clusters = {clustering.labels[index] for index in surviving}
        silhouette = clustering.silhouette
        has_weak_clusters = silhouette is None or silhouette < self._config.min_silhouette
        has_too_few_units = len(surviving) < self._config.min_units_for_clustering
        has_too_few_clusters = len(surviving_clusters) < MINIMUM_TOPIC_CLUSTERS
        if has_too_few_units or has_weak_clusters or has_too_few_clusters:
            return "heading_tree"
        return "topic_clusters"

    def _root_folder(
        self,
        request: CompositionRequest,
        converted: Sequence[ConversionResult],
        units: Sequence[KnowledgeUnit],
        surviving: Sequence[int],
        clustering: TopicClusteringResult,
        layout: BundleLayout,
    ) -> TopicFolder:
        description = f"Knowledge base generated from {len(converted)} documents."
        if layout == "heading_tree":
            return heading_tree_root_folder(
                surviving,
                units,
                clustering.document_terms,
                title=request.title,
                description=description,
            )
        planner = TopicFolderPlanner(
            clustering=clustering,
            config=self._config,
            cluster_subset=partial(self._cluster_subset, units),
        )
        return planner.root_folder(surviving, title=request.title, description=description)

    def _related_links(
        self,
        index: int,
        concept_paths: dict[int, str],
        units: Sequence[KnowledgeUnit],
        similarities: Sequence[Sequence[float]],
    ) -> list[str]:
        candidates = sorted(
            (-similarities[index][other], concept_paths[other], other)
            for other in concept_paths
            if other != index and similarities[index][other] >= self._config.min_related_similarity
        )[: self._config.related_links_per_concept]
        own_path = concept_paths[index]
        return [
            f"- [{units[other].title}]({_relative_link(own_path, path)})"
            for _, path, other in candidates
        ]

    def _concept(
        self,
        index: int,
        *,
        units: Sequence[KnowledgeUnit],
        concept_paths: dict[int, str],
        sources: Sequence[SourceCitation],
        similarities: Sequence[Sequence[float]],
        document_terms: Sequence[Sequence[str]],
    ) -> ComposedConcept:
        unit = units[index]
        source_lines = [
            f"_Source: {HEADING_PATH_SEPARATOR.join((source.title, *unit.heading_path[1:]))}_"
            f"[^{source.id}]"
            if position == 0
            else f"_Also in: {source.title}_[^{source.id}]"
            for position, source in enumerate(sources)
        ]
        related_links = self._related_links(index, concept_paths, units, similarities)
        related_section = ["## Related", "\n".join(related_links)] if related_links else []
        footnotes = "\n".join(f"[^{source.id}]: {source.title}" for source in sources)
        body = "\n\n".join(
            [
                f"# {unit.title}",
                _without_local_markdown_links(render_blocks(unit.blocks)),
                "\n".join(source_lines),
                *related_section,
                footnotes,
            ]
        )
        return ComposedConcept(
            path=concept_paths[index],
            concept_type=concept_type_of(unit),
            title=unit.title,
            description=describe_unit(unit),
            tags=tuple(document_terms[index][: self._config.tags_per_concept]),
            sources=tuple(sources),
            body=f"{body}\n",
        )

    def _indexes(
        self,
        folder: TopicFolder,
        units: Sequence[KnowledgeUnit],
        concept_paths: dict[int, str],
        descriptions_by_path: dict[str, str],
    ) -> tuple[ComposedIndex, ...]:
        index_path = posixpath.join(folder.path, INDEX_FILE_NAME)
        folder_entries = [
            ComposedIndexEntry(
                title=subfolder.title,
                link=_relative_link(index_path, posixpath.join(subfolder.path, INDEX_FILE_NAME)),
                description=subfolder.description,
            )
            for subfolder in folder.subfolders
        ]
        concept_entries = [
            ComposedIndexEntry(
                title=units[unit_index].title,
                link=_relative_link(index_path, concept_paths[unit_index]),
                description=descriptions_by_path[concept_paths[unit_index]],
            )
            for unit_index in folder.unit_indices
        ]
        own_index = ComposedIndex(
            directory=folder.path,
            title=folder.title,
            body_intro=folder.description,
            entries=(*folder_entries, *concept_entries),
        )
        nested_indexes = tuple(
            nested
            for subfolder in folder.subfolders
            for nested in self._indexes(subfolder, units, concept_paths, descriptions_by_path)
        )
        return (own_index, *nested_indexes)

    def _log(
        self, request: CompositionRequest, converted_documents: int, layout: BundleLayout
    ) -> tuple[ComposedLogEntry, ...]:
        skipped_lines = [
            f"{conversion.document.file_name}: {_skip_reason(conversion)}"
            for conversion in request.documents
            if conversion.status is not ConversionStatus.CONVERTED
        ]
        lines = (
            f"Generated by {self.name} from {converted_documents} documents (layout: {layout}).",
            *skipped_lines,
        )
        today = request.generated_at.date()
        same_day = next((entry for entry in request.previous_log if entry.day == today), None)
        earlier_entries = tuple(entry for entry in request.previous_log if entry.day != today)
        todays_entry = ComposedLogEntry(
            day=today, lines=(*lines, *(same_day.lines if same_day else ()))
        )
        return tuple(
            sorted((todays_entry, *earlier_entries), key=lambda entry: entry.day, reverse=True)
        )
