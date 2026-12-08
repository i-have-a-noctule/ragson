from collections.abc import Sequence
from functools import partial
from typing import override

from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.bundle_assembly import (
    DOCUMENT_NOUN,
    bundle_indexes,
    bundle_log,
    citations,
    concept_body,
    concept_paths,
    count_phrase,
)
from rag_sdk.authoring.clustering import TopicClusterer
from rag_sdk.authoring.concept_typing import concept_type_of
from rag_sdk.authoring.descriptions import describe_unit
from rag_sdk.authoring.errors import CompositionTooLargeError, NoConvertibleDocumentsError
from rag_sdk.authoring.folder_layouts import (
    TopicFolderPlanner,
    folder_count,
    heading_tree_root_folder,
)
from rag_sdk.authoring.schemas import (
    COMPOSITION_STEP_ASSEMBLING,
    COMPOSITION_STEP_CLUSTERING,
    COMPOSITION_STEP_SEGMENTING,
    BundleComposerName,
    BundleLayout,
    ComposedBundle,
    ComposedConcept,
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
from rag_sdk.conversion.block_rendering import render_blocks
from rag_sdk.conversion.schemas import ConversionResult, ConversionStatus
from rag_sdk.core.progress import ProgressListener, ProgressUpdate
from rag_sdk.tracing.base import TracingRuntime

MAX_UNITS = 2000
MINIMUM_TOPIC_CLUSTERS = 2
SINGLE_STEP_TOTAL = 1


def _stage_started(step: str) -> ProgressUpdate:
    return ProgressUpdate(step=step, done=0, total=SINGLE_STEP_TOTAL)


def _topic_document(unit: KnowledgeUnit) -> TopicDocument:
    return TopicDocument(key=unit.key, title=unit.title, text=render_blocks(unit.blocks))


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
    def _compose(
        self, request: CompositionRequest, progress: ProgressListener
    ) -> CompositionResult:
        progress(_stage_started(COMPOSITION_STEP_SEGMENTING))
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
        progress(_stage_started(COMPOSITION_STEP_CLUSTERING))
        clustering = self._cluster(units, self._config.cluster_distance_threshold)
        surviving, source_documents = _merge_duplicates(
            units, clustering.similarities, self._config.duplicate_similarity
        )
        layout = self._layout(surviving, clustering)
        progress(_stage_started(COMPOSITION_STEP_ASSEMBLING))
        root_folder = self._root_folder(request, converted, units, surviving, clustering, layout)
        titles = [unit.title for unit in units]
        paths = concept_paths(root_folder, titles)
        citations_by_document = citations(request.knowledge_base_id, converted)
        concepts = tuple(
            self._concept(
                index,
                units=units,
                paths=paths,
                sources=[citations_by_document[document] for document in source_documents[index]],
                similarities=clustering.similarities,
                document_terms=clustering.document_terms,
            )
            for index in sorted(paths, key=paths.__getitem__)
        )
        descriptions_by_path = {concept.path: concept.description for concept in concepts}
        bundle = ComposedBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            concepts=concepts,
            indexes=bundle_indexes(
                root_folder, titles=titles, paths=paths, descriptions_by_path=descriptions_by_path
            ),
            log=bundle_log(
                request, composer=self.name, converted_documents=len(converted), layout=layout
            ),
        )
        progress(
            ProgressUpdate(
                step=COMPOSITION_STEP_ASSEMBLING, done=SINGLE_STEP_TOTAL, total=SINGLE_STEP_TOTAL
            )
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
        description = (
            f"Knowledge base generated from {count_phrase(len(converted), DOCUMENT_NOUN)}."
        )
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

    def _related(
        self,
        index: int,
        paths: dict[int, str],
        units: Sequence[KnowledgeUnit],
        similarities: Sequence[Sequence[float]],
    ) -> list[tuple[str, str]]:
        candidates = sorted(
            (-similarities[index][other], paths[other], other)
            for other in paths
            if other != index and similarities[index][other] >= self._config.min_related_similarity
        )[: self._config.related_links_per_concept]
        return [(units[other].title, path) for _, path, other in candidates]

    def _concept(
        self,
        index: int,
        *,
        units: Sequence[KnowledgeUnit],
        paths: dict[int, str],
        sources: Sequence[SourceCitation],
        similarities: Sequence[Sequence[float]],
        document_terms: Sequence[Sequence[str]],
    ) -> ComposedConcept:
        unit = units[index]
        return ComposedConcept(
            path=paths[index],
            concept_type=concept_type_of(unit),
            title=unit.title,
            description=describe_unit(unit),
            tags=tuple(document_terms[index][: self._config.tags_per_concept]),
            sources=tuple(sources),
            body=concept_body(
                unit,
                title=unit.title,
                own_path=paths[index],
                sources=sources,
                related=self._related(index, paths, units, similarities),
            ),
        )
