from rag_sdk.authoring.clustering import TopicClusterer
from rag_sdk.authoring.composers.hybrid_topic import HybridTopicComposer
from rag_sdk.authoring.schemas import (
    SEMANTIC_TOPIC_COMPOSER_CONFIG,
    BundleComposerName,
    HybridTopicComposerConfig,
)
from rag_sdk.tracing.base import TracingRuntime


class SemanticTopicComposer(HybridTopicComposer):
    name = BundleComposerName.SEMANTIC_TOPIC

    def __init__(
        self,
        *,
        clusterer: TopicClusterer,
        config: HybridTopicComposerConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(
            clusterer=clusterer, config=config or SEMANTIC_TOPIC_COMPOSER_CONFIG, tracing=tracing
        )
