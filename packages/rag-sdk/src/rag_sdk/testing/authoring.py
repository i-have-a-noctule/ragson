from typing import ClassVar

from typing_extensions import override

from rag_sdk.authoring.clustering import TopicClusterer
from rag_sdk.authoring.schemas import (
    TopicClustererName,
    TopicClusteringRequest,
    TopicClusteringResult,
)

SAME_TOPIC_SIMILARITY = 0.5
FAKE_SILHOUETTE = 0.5
MINIMUM_TOPICS_FOR_SILHOUETTE = 2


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
