from collections.abc import Sequence
from typing import ClassVar

from typing_extensions import override

from rag_sdk.authoring.clustering import TopicClusterer
from rag_sdk.authoring.planning import ConceptPlanner
from rag_sdk.authoring.schemas import (
    AgentConceptProposal,
    AgentFolderProposal,
    ConceptCatalogue,
    ConceptCatalogueRequest,
    ConceptPlannerName,
    FolderPlan,
    FolderPlanRequest,
    TopicClustererName,
    TopicClusteringRequest,
    TopicClusteringResult,
)
from rag_sdk.core.schemas import ModelUsage
from rag_sdk.tracing.base import TracingRuntime

SAME_TOPIC_SIMILARITY = 0.5
FAKE_SILHOUETTE = 0.5
MINIMUM_TOPICS_FOR_SILHOUETTE = 2
FAKE_PLANNER_USAGE = ModelUsage(prompt_tokens=10, completion_tokens=5)


def _topic_word(title: str) -> str:
    words = title.casefold().split()
    return words[0] if words else ""


def _similarity(first_topic: str, second_topic: str) -> float:
    return SAME_TOPIC_SIMILARITY if first_topic == second_topic else 0.0


class FakeTopicClusterer(TopicClusterer):
    name: ClassVar[TopicClustererName] = TopicClustererName.SCIKIT_LEARN

    @override
    def _cluster(self, request: TopicClusteringRequest) -> TopicClusteringResult:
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
        concepts: Sequence[AgentConceptProposal],
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._folders = tuple(folders)
        self._concepts = tuple(concepts)
        self.folder_requests: list[FolderPlanRequest] = []
        self.catalogue_requests: list[ConceptCatalogueRequest] = []

    @override
    def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        self.folder_requests.append(request)
        return FolderPlan(folders=self._folders, usage=FAKE_PLANNER_USAGE)

    @override
    def _catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue:
        self.catalogue_requests.append(request)
        batch_unit_ids = {unit.unit_id for unit in request.units}
        return ConceptCatalogue(
            concepts=tuple(concept for concept in self._concepts if concept.id in batch_unit_ids),
            usage=FAKE_PLANNER_USAGE,
        )
