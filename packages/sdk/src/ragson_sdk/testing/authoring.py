from collections.abc import Sequence
from typing import ClassVar, override

from ragson_sdk.authoring.clustering import TopicClusterer
from ragson_sdk.authoring.planning import ConceptPlanner
from ragson_sdk.authoring.schemas import (
    AgentFileProposal,
    AgentFolderProposal,
    ConceptPlannerName,
    FileCatalogue,
    FileCatalogueRequest,
    FolderPlan,
    FolderPlanRequest,
    TopicClustererName,
    TopicClusteringRequest,
    TopicClusteringResult,
)
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.tracing.base import TracingRuntime

SAME_TOPIC_SIMILARITY = 0.5
FAKE_SILHOUETTE = 0.5
MINIMUM_TOPICS_FOR_SILHOUETTE = 2
FAKE_PLANNER_USAGE = ModelUsage(prompt_tokens=10, completion_tokens=5, calls=1)


def _topic_word(title: str) -> str:
    words = title.casefold().split()
    return words[0] if words else ""


def _similarity(first_topic: str, second_topic: str) -> float:
    return SAME_TOPIC_SIMILARITY if first_topic == second_topic else 0.0


class FakeTopicClusterer(TopicClusterer):
    name: ClassVar[TopicClustererName] = TopicClustererName.SCIKIT_LEARN

    @override
    async def _cluster(self, request: TopicClusteringRequest) -> TopicClusteringResult:
        topics = [_topic_word(document.title) for document in request.documents]
        ordered_topics = list(dict.fromkeys(topics))
        labels = tuple(ordered_topics.index(topic) for topic in topics)
        has_comparable_topics = MINIMUM_TOPICS_FOR_SILHOUETTE <= len(ordered_topics) < len(topics)
        return TopicClusteringResult(
            labels=labels,
            cluster_terms=tuple((topic,) for topic in ordered_topics),
            document_terms=tuple((topic,) for topic in topics),
            similarities=tuple(
                tuple(
                    1.0 if row == column else _similarity(topics[row], topics[column])
                    for column in range(len(topics))
                )
                for row in range(len(topics))
            ),
            silhouette=FAKE_SILHOUETTE if has_comparable_topics else None,
        )


class FakeConceptPlanner(ConceptPlanner):
    name: ClassVar[ConceptPlannerName] = ConceptPlannerName.AGENT

    def __init__(
        self,
        *,
        folders: Sequence[AgentFolderProposal],
        files: Sequence[AgentFileProposal],
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._folders = tuple(folders)
        self._files = tuple(files)
        self.folder_requests: list[FolderPlanRequest] = []
        self.catalogue_requests: list[FileCatalogueRequest] = []

    @override
    async def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        self.folder_requests.append(request)
        return FolderPlan(folders=self._folders, usage=FAKE_PLANNER_USAGE)

    @override
    async def _catalogue(self, request: FileCatalogueRequest) -> FileCatalogue:
        self.catalogue_requests.append(request)
        batch_file_ids = {file.file_id for file in request.files}
        return FileCatalogue(
            files=tuple(file for file in self._files if file.id in batch_file_ids),
            usage=FAKE_PLANNER_USAGE,
        )
