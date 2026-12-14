from collections import Counter, defaultdict
from collections.abc import Awaitable, Callable, Sequence

from ragson_sdk.authoring.descriptions import describe_folder, spoken_list
from ragson_sdk.authoring.schemas import (
    HybridTopicComposerConfig,
    TopicClusteringResult,
    TopicFolder,
)
from ragson_sdk.authoring.slugs import unique_slugs

ROOT_FOLDER_PATH = ""
FALLBACK_FOLDER_TITLE = "General"
FOLDER_DESCRIPTION_TERMS = 3
RECLUSTER_THRESHOLD_FACTOR = 0.8
MINIMUM_SUBFOLDERS = 2
ANY_SIMILARITY = 0.0

SubsetClusterer = Callable[[Sequence[int], float], Awaitable[TopicClusteringResult]]


def _joined_path(parent_path: str, slug: str) -> str:
    return f"{parent_path}/{slug}" if parent_path else slug


def _folder_title(terms: Sequence[str]) -> str:
    if not terms:
        return FALLBACK_FOLDER_TITLE
    spoken = spoken_list(terms)
    return f"{spoken[:1].upper()}{spoken[1:]}"


def _common_terms(
    file_indices: Sequence[int], document_terms: Sequence[Sequence[str]], count: int
) -> tuple[str, ...]:
    term_counts = Counter(term for index in file_indices for term in document_terms[index])
    ranked_terms = sorted(
        term_counts.items(), key=lambda term_count: (-term_count[1], term_count[0])
    )
    return tuple(term for term, _ in ranked_terms[:count])


def _most_similar(
    index: int, candidates: Sequence[int], similarities: Sequence[Sequence[float]]
) -> tuple[int, float] | None:
    best: tuple[int, float] | None = None
    for candidate in candidates:
        similarity = similarities[index][candidate]
        if best is None or similarity > best[1]:
            best = (candidate, similarity)
    return best


def _members_by_label(labels: Sequence[int], file_indices: Sequence[int]) -> list[list[int]]:
    members: defaultdict[int, list[int]] = defaultdict(list)
    for position, file_index in enumerate(file_indices):
        members[labels[position]].append(file_index)
    return [members[label] for label in sorted(members)]


def _absorb_singletons(
    groups: Sequence[list[int]],
    similarities: Sequence[Sequence[float]],
    min_similarity: float,
) -> tuple[list[list[int]], list[int]]:
    multi_member_groups = [list(group) for group in groups if len(group) > 1]
    group_of_file = {
        file_index: position
        for position, group in enumerate(multi_member_groups)
        for file_index in group
    }
    grouped_files = sorted(group_of_file)
    leftovers: list[int] = []
    for singleton in (group[0] for group in groups if len(group) == 1):
        nearest = _most_similar(singleton, grouped_files, similarities)
        if nearest is not None and nearest[1] >= min_similarity:
            multi_member_groups[group_of_file[nearest[0]]].append(singleton)
        else:
            leftovers.append(singleton)
    return [sorted(group) for group in multi_member_groups], leftovers


class TopicFolderPlanner:
    def __init__(
        self,
        *,
        clustering: TopicClusteringResult,
        config: HybridTopicComposerConfig,
        cluster_subset: SubsetClusterer,
    ) -> None:
        self._clustering = clustering
        self._config = config
        self._cluster_subset = cluster_subset

    async def root_folder(
        self, file_indices: Sequence[int], *, title: str, description: str
    ) -> TopicFolder:
        labels = [self._clustering.labels[index] for index in file_indices]
        groups, leftovers = _absorb_singletons(
            _members_by_label(labels, file_indices),
            self._clustering.similarities,
            self._config.min_related_similarity,
        )
        if leftovers:
            groups.append(leftovers)
        groups.sort(key=min)
        group_terms = [self._group_terms(group, labels, file_indices) for group in groups]
        subfolders = await self._folders(
            ROOT_FOLDER_PATH,
            groups,
            group_terms,
            depth=1,
            threshold=self._config.cluster_distance_threshold,
        )
        return TopicFolder(
            path=ROOT_FOLDER_PATH,
            title=title,
            description=description,
            file_indices=(),
            subfolders=subfolders,
        )

    def _group_terms(
        self, group: Sequence[int], labels: Sequence[int], file_indices: Sequence[int]
    ) -> tuple[str, ...]:
        label_of_file = dict(zip(file_indices, labels, strict=True))
        majority_label, majority_size = Counter(
            label_of_file[index] for index in group
        ).most_common(1)[0]
        if majority_size > 1:
            return self._clustering.cluster_terms[majority_label]
        return _common_terms(group, self._clustering.document_terms, self._config.folder_name_terms)

    async def _folders(
        self,
        parent_path: str,
        groups: Sequence[Sequence[int]],
        group_terms: Sequence[Sequence[str]],
        *,
        depth: int,
        threshold: float,
    ) -> tuple[TopicFolder, ...]:
        name_terms = [terms[: self._config.folder_name_terms] for terms in group_terms]
        slugs = unique_slugs(["-".join(terms) for terms in name_terms])
        return tuple(
            [
                await self._folder(
                    _joined_path(parent_path, slug),
                    group,
                    terms,
                    depth=depth,
                    threshold=threshold,
                )
                for slug, group, terms in zip(slugs, groups, group_terms, strict=True)
            ]
        )

    async def _folder(
        self,
        path: str,
        group: Sequence[int],
        terms: Sequence[str],
        *,
        depth: int,
        threshold: float,
    ) -> TopicFolder:
        folder = TopicFolder(
            path=path,
            title=_folder_title(terms[: self._config.folder_name_terms]),
            description=describe_folder(terms[:FOLDER_DESCRIPTION_TERMS]),
            file_indices=tuple(group),
        )
        is_oversized = len(group) > self._config.max_files_per_folder
        can_nest = depth < self._config.max_folder_depth
        if not (is_oversized and can_nest):
            return folder
        nested_threshold = threshold * RECLUSTER_THRESHOLD_FACTOR
        subclustering = await self._cluster_subset(group, nested_threshold)
        subgroups, leftovers = _absorb_singletons(
            _members_by_label(subclustering.labels, group),
            self._clustering.similarities,
            ANY_SIMILARITY,
        )
        if len(subgroups) < MINIMUM_SUBFOLDERS or leftovers:
            return folder
        subgroup_terms = [
            _common_terms(subgroup, self._clustering.document_terms, FOLDER_DESCRIPTION_TERMS)
            for subgroup in subgroups
        ]
        subfolders = await self._folders(
            path, subgroups, subgroup_terms, depth=depth + 1, threshold=nested_threshold
        )
        return folder.model_copy(update={"file_indices": (), "subfolders": subfolders})


def folder_count(folder: TopicFolder) -> int:
    return sum(1 + folder_count(subfolder) for subfolder in folder.subfolders)
