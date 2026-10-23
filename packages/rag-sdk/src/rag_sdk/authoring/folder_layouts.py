from collections import Counter, defaultdict
from collections.abc import Callable, Sequence

from rag_sdk.authoring.descriptions import describe_folder, spoken_list
from rag_sdk.authoring.schemas import (
    HybridTopicComposerConfig,
    KnowledgeUnit,
    TopicClusteringResult,
    TopicFolder,
)
from rag_sdk.authoring.slugs import unique_slugs

ROOT_FOLDER_PATH = ""
NO_SECTION = ""
FALLBACK_FOLDER_TITLE = "General"
FOLDER_DESCRIPTION_TERMS = 3
RECLUSTER_THRESHOLD_FACTOR = 0.8
SECTION_FOLDER_MINIMUM_UNITS = 2
MINIMUM_SUBFOLDERS = 2
ANY_SIMILARITY = 0.0

SubsetClusterer = Callable[[Sequence[int], float], TopicClusteringResult]


def _joined_path(parent_path: str, slug: str) -> str:
    return f"{parent_path}/{slug}" if parent_path else slug


def _folder_title(terms: Sequence[str]) -> str:
    if not terms:
        return FALLBACK_FOLDER_TITLE
    spoken = spoken_list(terms)
    return f"{spoken[:1].upper()}{spoken[1:]}"


def _common_terms(
    unit_indices: Sequence[int], document_terms: Sequence[Sequence[str]], count: int
) -> tuple[str, ...]:
    term_counts = Counter(term for index in unit_indices for term in document_terms[index])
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


def _members_by_label(labels: Sequence[int], unit_indices: Sequence[int]) -> list[list[int]]:
    members: defaultdict[int, list[int]] = defaultdict(list)
    for position, unit_index in enumerate(unit_indices):
        members[labels[position]].append(unit_index)
    return [members[label] for label in sorted(members)]


def _absorb_singletons(
    groups: Sequence[list[int]],
    similarities: Sequence[Sequence[float]],
    min_similarity: float,
) -> tuple[list[list[int]], list[int]]:
    multi_member_groups = [list(group) for group in groups if len(group) > 1]
    group_of_unit = {
        unit_index: position
        for position, group in enumerate(multi_member_groups)
        for unit_index in group
    }
    grouped_units = sorted(group_of_unit)
    leftovers: list[int] = []
    for singleton in (group[0] for group in groups if len(group) == 1):
        nearest = _most_similar(singleton, grouped_units, similarities)
        if nearest is not None and nearest[1] >= min_similarity:
            multi_member_groups[group_of_unit[nearest[0]]].append(singleton)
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

    def root_folder(
        self, unit_indices: Sequence[int], *, title: str, description: str
    ) -> TopicFolder:
        labels = [self._clustering.labels[index] for index in unit_indices]
        groups, leftovers = _absorb_singletons(
            _members_by_label(labels, unit_indices),
            self._clustering.similarities,
            self._config.min_related_similarity,
        )
        if leftovers:
            groups.append(leftovers)
        groups.sort(key=min)
        group_terms = [self._group_terms(group, labels, unit_indices) for group in groups]
        subfolders = self._folders(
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
            unit_indices=(),
            subfolders=subfolders,
        )

    def _group_terms(
        self, group: Sequence[int], labels: Sequence[int], unit_indices: Sequence[int]
    ) -> tuple[str, ...]:
        label_of_unit = dict(zip(unit_indices, labels, strict=True))
        majority_label, majority_size = Counter(
            label_of_unit[index] for index in group
        ).most_common(1)[0]
        if majority_size > 1:
            return self._clustering.cluster_terms[majority_label]
        return _common_terms(group, self._clustering.document_terms, self._config.folder_name_terms)

    def _folders(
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
            self._folder(
                _joined_path(parent_path, slug),
                group,
                terms,
                depth=depth,
                threshold=threshold,
            )
            for slug, group, terms in zip(slugs, groups, group_terms, strict=True)
        )

    def _folder(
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
            unit_indices=tuple(group),
        )
        is_oversized = len(group) > self._config.max_concepts_per_folder
        can_nest = depth < self._config.max_folder_depth
        if not (is_oversized and can_nest):
            return folder
        nested_threshold = threshold * RECLUSTER_THRESHOLD_FACTOR
        subclustering = self._cluster_subset(group, nested_threshold)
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
        subfolders = self._folders(
            path, subgroups, subgroup_terms, depth=depth + 1, threshold=nested_threshold
        )
        return folder.model_copy(update={"unit_indices": (), "subfolders": subfolders})


def _section_folders(
    parent_path: str,
    unit_indices: Sequence[int],
    units: Sequence[KnowledgeUnit],
    document_terms: Sequence[Sequence[str]],
) -> tuple[tuple[int, ...], tuple[TopicFolder, ...]]:
    units_by_section: defaultdict[str, list[int]] = defaultdict(list)
    for index in unit_indices:
        heading_path = units[index].heading_path
        section = heading_path[1] if len(heading_path) > 1 else NO_SECTION
        units_by_section[section].append(index)
    loose_units = list(units_by_section.pop(NO_SECTION, []))
    section_groups: list[tuple[str, list[int]]] = []
    for section, members in units_by_section.items():
        if len(members) >= SECTION_FOLDER_MINIMUM_UNITS:
            section_groups.append((section, members))
        else:
            loose_units.extend(members)
    slugs = unique_slugs([section for section, _ in section_groups])
    folders = tuple(
        TopicFolder(
            path=_joined_path(parent_path, slug),
            title=section,
            description=describe_folder(
                _common_terms(members, document_terms, FOLDER_DESCRIPTION_TERMS)
            ),
            unit_indices=tuple(members),
        )
        for slug, (section, members) in zip(slugs, section_groups, strict=True)
    )
    return tuple(sorted(loose_units)), folders


def heading_tree_root_folder(
    unit_indices: Sequence[int],
    units: Sequence[KnowledgeUnit],
    document_terms: Sequence[Sequence[str]],
    *,
    title: str,
    description: str,
) -> TopicFolder:
    units_by_document: defaultdict[str, list[int]] = defaultdict(list)
    for index in unit_indices:
        units_by_document[units[index].document.sha256].append(index)
    if len(units_by_document) == 1:
        loose_units, folders = _section_folders(
            ROOT_FOLDER_PATH, unit_indices, units, document_terms
        )
        return TopicFolder(
            path=ROOT_FOLDER_PATH,
            title=title,
            description=description,
            unit_indices=loose_units,
            subfolders=folders,
        )
    single_unit_documents = [group[0] for group in units_by_document.values() if len(group) == 1]
    document_groups = [group for group in units_by_document.values() if len(group) > 1]
    document_titles = [units[group[0]].document_title for group in document_groups]
    document_folders: list[TopicFolder] = []
    for slug, document_title, group in zip(
        unique_slugs(document_titles), document_titles, document_groups, strict=True
    ):
        loose_units, section_folders = _section_folders(slug, group, units, document_terms)
        document_folders.append(
            TopicFolder(
                path=slug,
                title=document_title,
                description=f"Sections of {document_title}.",
                unit_indices=loose_units,
                subfolders=section_folders,
            )
        )
    return TopicFolder(
        path=ROOT_FOLDER_PATH,
        title=title,
        description=description,
        unit_indices=tuple(single_unit_documents),
        subfolders=tuple(document_folders),
    )


def folder_count(folder: TopicFolder) -> int:
    return sum(1 + folder_count(subfolder) for subfolder in folder.subfolders)
