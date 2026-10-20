from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.composers.hybrid_topic import HybridTopicComposer
from rag_sdk.authoring.schemas import BundleComposerName
from rag_sdk.tracing.base import TracingRuntime


def build_bundle_composer(name: BundleComposerName, *, tracing: TracingRuntime) -> BundleComposer:
    match name:
        case BundleComposerName.HYBRID_TOPIC:
            # Deferred so scikit-learn loads only when a draft is composed, not at server start.
            from rag_sdk.integrations.scikit_learn.topic_clusterer import (  # noqa: PLC0415
                ScikitLearnTopicClusterer,
            )

            return HybridTopicComposer(
                clusterer=ScikitLearnTopicClusterer(tracing=tracing), tracing=tracing
            )
