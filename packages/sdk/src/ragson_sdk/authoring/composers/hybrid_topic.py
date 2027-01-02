import os
from collections import defaultdict
from collections.abc import Mapping, Sequence, Set
from functools import partial
from pathlib import PurePath
from typing import override

from ragson_sdk.authoring.asset_paths import asset_paths
from ragson_sdk.authoring.base import BundleComposer
from ragson_sdk.authoring.bundle_log import FILE_NOUN, bundle_log, count_phrase
from ragson_sdk.authoring.clustering import TopicClusterer
from ragson_sdk.authoring.concept_typing import concept_type_of_file
from ragson_sdk.authoring.descriptions import describe_file, title_of_file
from ragson_sdk.authoring.errors import CompositionTooLargeError
from ragson_sdk.authoring.folder_layouts import ROOT_FOLDER_PATH, TopicFolderPlanner, folder_count
from ragson_sdk.authoring.schemas import (
    COMPOSITION_STEP_CLUSTERING,
    AssetBundle,
    AssetEntry,
    AssetFolder,
    BundleComposerName,
    BundleLayout,
    CompositionRequest,
    CompositionResult,
    DuplicatePair,
    FileForComposition,
    HybridTopicComposerConfig,
    TopicClusteringRequest,
    TopicClusteringResult,
    TopicDocument,
    TopicFolder,
)
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.tracing.base import TracingRuntime

MINIMUM_TOPIC_CLUSTERS = 2
MINIMUM_SHARED_NAME_CHARACTERS = 4
SINGLE_STEP_TOTAL = 1


def _topic_document(file: FileForComposition, max_characters: int) -> TopicDocument:
    return TopicDocument(
        key=file.file_name, title=title_of_file(file), text=file.text[:max_characters]
    )


def _directories_of(folder: TopicFolder) -> dict[int, str]:
    directories = dict.fromkeys(folder.file_indices, folder.path)
    for subfolder in folder.subfolders:
        directories.update(_directories_of(subfolder))
    return directories


def _asset_folders(folder: TopicFolder) -> list[AssetFolder]:
    folders: list[AssetFolder] = []
    for subfolder in folder.subfolders:
        folders.append(
            AssetFolder(
                directory=subfolder.path, title=subfolder.title, intro=subfolder.description
            )
        )
        folders.extend(_asset_folders(subfolder))
    return folders


def _shared_name_characters(first_name: str, second_name: str) -> int:
    return len(
        os.path.commonprefix(
            [PurePath(first_name).stem.casefold(), PurePath(second_name).stem.casefold()]
        )
    )


def _nearest_name_directory(file_name: str, directory_of_name: Mapping[str, str]) -> str:
    best = max(
        directory_of_name,
        key=lambda other_name: _shared_name_characters(file_name, other_name),
        default=None,
    )
    has_shared_name = (
        best is not None
        and _shared_name_characters(file_name, best) >= MINIMUM_SHARED_NAME_CHARACTERS
    )
    return directory_of_name[best] if best is not None and has_shared_name else ROOT_FOLDER_PATH


def _kept_and_duplicate(
    first: FileForComposition, second: FileForComposition
) -> tuple[FileForComposition, FileForComposition]:
    first_is_kept = (first.document.size_bytes, second.file_name) >= (
        second.document.size_bytes,
        first.file_name,
    )
    return (first, second) if first_is_kept else (second, first)


def _duplicate_partners(duplicates: Sequence[DuplicatePair]) -> Mapping[str, Set[str]]:
    partners: defaultdict[str, set[str]] = defaultdict(set)
    for pair in duplicates:
        partners[pair.kept].add(pair.duplicate)
        partners[pair.duplicate].add(pair.kept)
    return partners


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
    async def _compose(
        self, request: CompositionRequest, progress: ProgressListener
    ) -> CompositionResult:
        files = request.files
        if len(files) > self._config.max_files:
            raise CompositionTooLargeError(files=len(files), limit=self._config.max_files)
        text_files = [file for file in files if file.has_text]
        progress(ProgressUpdate(step=COMPOSITION_STEP_CLUSTERING, done=0, total=SINGLE_STEP_TOTAL))
        clustering = await self._cluster(text_files) if text_files else None
        layout = self._layout(text_files, clustering)
        root_folder = await self._root_folder(request, text_files, clustering, layout)
        composition = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._composition,
            request,
            text_files,
            clustering,
            root_folder,
            layout,
        )
        progress(
            ProgressUpdate(
                step=COMPOSITION_STEP_CLUSTERING, done=SINGLE_STEP_TOTAL, total=SINGLE_STEP_TOTAL
            )
        )
        return composition

    def _composition(
        self,
        request: CompositionRequest,
        text_files: Sequence[FileForComposition],
        clustering: TopicClusteringResult | None,
        root_folder: TopicFolder,
        layout: BundleLayout,
    ) -> CompositionResult:
        files = request.files
        directory_of_text_file = {
            text_files[index].file_name: directory
            for index, directory in _directories_of(root_folder).items()
        }
        paths = asset_paths(
            {
                file.file_name: directory_of_text_file.get(file.file_name)
                or _nearest_name_directory(file.file_name, directory_of_text_file)
                for file in files
            }
        )
        duplicates = self._duplicates(text_files, clustering, paths)
        text_paths = [paths[text_file.file_name] for text_file in text_files]
        position_of_path = {path: position for position, path in enumerate(text_paths)}
        partners_of_path = _duplicate_partners(duplicates)
        assets = tuple(
            self._entry(
                file,
                paths[file.file_name],
                text_paths,
                clustering,
                text_position=position_of_path.get(paths[file.file_name]),
                duplicate_partners=partners_of_path.get(paths[file.file_name], frozenset()),
            )
            for file in files
        )
        bundle = AssetBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            description=root_folder.description,
            assets=tuple(sorted(assets, key=lambda entry: entry.path)),
            folders=tuple(_asset_folders(root_folder)),
            log=bundle_log(request, composer=self.name, layout=layout),
        )
        return CompositionResult(
            bundle=bundle,
            composer=self.name,
            layout=layout,
            folders=folder_count(root_folder),
            duplicates=duplicates,
        )

    async def _cluster(
        self, text_files: Sequence[FileForComposition], distance_threshold: float | None = None
    ) -> TopicClusteringResult:
        return await self._clusterer.cluster(
            TopicClusteringRequest(
                documents=tuple(
                    _topic_document(file, self._config.clustering_text_characters)
                    for file in text_files
                ),
                distance_threshold=distance_threshold or self._config.cluster_distance_threshold,
                top_terms=max(self._config.folder_name_terms, self._config.tags_per_file),
            )
        )

    async def _cluster_subset(
        self,
        text_files: Sequence[FileForComposition],
        subset: Sequence[int],
        distance_threshold: float,
    ) -> TopicClusteringResult:
        return await self._cluster([text_files[index] for index in subset], distance_threshold)

    def _layout(
        self,
        text_files: Sequence[FileForComposition],
        clustering: TopicClusteringResult | None,
    ) -> BundleLayout:
        if clustering is None:
            return "flat"
        silhouette = clustering.silhouette
        has_weak_clusters = silhouette is None or silhouette < self._config.min_silhouette
        has_too_few_files = len(text_files) < self._config.min_files_for_clustering
        has_too_few_clusters = clustering.cluster_count < MINIMUM_TOPIC_CLUSTERS
        if has_too_few_files or has_weak_clusters or has_too_few_clusters:
            return "flat"
        return "topic_clusters"

    async def _root_folder(
        self,
        request: CompositionRequest,
        text_files: Sequence[FileForComposition],
        clustering: TopicClusteringResult | None,
        layout: BundleLayout,
    ) -> TopicFolder:
        description = (
            f"Knowledge base generated from {count_phrase(len(request.files), FILE_NOUN)}."
        )
        if layout == "flat" or clustering is None:
            return TopicFolder(
                path=ROOT_FOLDER_PATH,
                title=request.title,
                description=description,
                file_indices=tuple(range(len(text_files))),
            )
        planner = TopicFolderPlanner(
            clustering=clustering,
            config=self._config,
            cluster_subset=partial(self._cluster_subset, text_files),
        )
        return await planner.root_folder(
            range(len(text_files)), title=request.title, description=description
        )

    def _duplicates(
        self,
        text_files: Sequence[FileForComposition],
        clustering: TopicClusteringResult | None,
        paths: Mapping[str, str],
    ) -> tuple[DuplicatePair, ...]:
        if clustering is None:
            return ()
        pairs: list[DuplicatePair] = []
        for first_index, first in enumerate(text_files):
            for second_index in range(first_index + 1, len(text_files)):
                similarity = clustering.similarities[first_index][second_index]
                if similarity < self._config.duplicate_similarity:
                    continue
                kept, duplicate = _kept_and_duplicate(first, text_files[second_index])
                pairs.append(
                    DuplicatePair(
                        kept=paths[kept.file_name],
                        duplicate=paths[duplicate.file_name],
                        similarity=similarity,
                    )
                )
        return tuple(pairs)

    def _related(
        self,
        text_position: int,
        text_paths: Sequence[str],
        clustering: TopicClusteringResult,
        duplicate_partners: Set[str],
    ) -> tuple[str, ...]:
        similarities = clustering.similarities[text_position]
        candidates = sorted(
            (-similarities[other], text_paths[other])
            for other in range(len(text_paths))
            if other != text_position
            and similarities[other] >= self._config.min_related_similarity
            and text_paths[other] not in duplicate_partners
        )
        return tuple(path for _, path in candidates[: self._config.related_links_per_file])

    def _entry(
        self,
        file: FileForComposition,
        own_path: str,
        text_paths: Sequence[str],
        clustering: TopicClusteringResult | None,
        *,
        text_position: int | None,
        duplicate_partners: Set[str],
    ) -> AssetEntry:
        title = title_of_file(file)
        blocks = blocks_from_markdown(file.text)
        related: tuple[str, ...] = ()
        tags: tuple[str, ...] = ()
        if clustering is not None and text_position is not None:
            related = self._related(text_position, text_paths, clustering, duplicate_partners)
            tags = clustering.document_terms[text_position][: self._config.tags_per_file]
        return AssetEntry(
            path=own_path,
            source_file_name=file.file_name,
            concept_type=concept_type_of_file(file, title, blocks),
            title=title,
            description=describe_file(file, blocks),
            tags=tags,
            related=related,
            parsed=file.has_text,
        )
