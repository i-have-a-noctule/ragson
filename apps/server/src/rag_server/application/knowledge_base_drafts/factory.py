from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.composers.agentic import AgenticComposer
from rag_sdk.authoring.composers.hybrid_topic import HybridTopicComposer
from rag_sdk.authoring.composers.semantic_topic import SemanticTopicComposer
from rag_sdk.authoring.schemas import BundleComposerName, TabularStrategy
from rag_sdk.authoring.table_describers.base import TableDescriber
from rag_sdk.authoring.table_describers.language_model import LanguageModelTableDescriber
from rag_sdk.authoring.table_describers.template import TemplateTableDescriber
from rag_sdk.authoring.table_profiles import TableProfileAuthor
from rag_sdk.tracing.base import TracingRuntime
from rag_server.agents.bundle_authoring.planner import AgentConceptPlanner
from rag_server.application.knowledge_base_drafts.errors import OrganiserUnavailableError
from rag_server.application.knowledge_base_drafts.organisers import ComposerModels
from rag_server.config import Settings

MISSING_EMBEDDING_MODEL = "no local embedding model was resolved"
MISSING_LANGUAGE_MODEL = "no language model was resolved"


def build_bundle_composer(
    name: BundleComposerName,
    *,
    models: ComposerModels,
    settings: Settings,
    tracing: TracingRuntime,
) -> BundleComposer:
    # scikit-learn is imported here so it loads only when a draft is composed, not at server start.
    match name:
        case BundleComposerName.HYBRID_TOPIC:
            from rag_sdk.integrations.scikit_learn.topic_clusterer import (  # noqa: PLC0415
                ScikitLearnTopicClusterer,
            )

            return HybridTopicComposer(
                clusterer=ScikitLearnTopicClusterer(tracing=tracing), tracing=tracing
            )
        case BundleComposerName.SEMANTIC_TOPIC:
            from rag_sdk.integrations.scikit_learn.topic_clusterer import (  # noqa: PLC0415
                ScikitLearnEmbeddingTopicClusterer,
            )

            if models.embedding_model is None:
                raise OrganiserUnavailableError(composer=name, reason=MISSING_EMBEDDING_MODEL)
            return SemanticTopicComposer(
                clusterer=ScikitLearnEmbeddingTopicClusterer(
                    embedding_model=models.embedding_model, tracing=tracing
                ),
                tracing=tracing,
            )
        case BundleComposerName.AGENTIC:
            if models.language_model is None:
                raise OrganiserUnavailableError(composer=name, reason=MISSING_LANGUAGE_MODEL)
            planner = AgentConceptPlanner(
                language_model=models.language_model, settings=settings, tracing=tracing
            )
            return AgenticComposer(planner=planner, tracing=tracing)


def _table_describer(models: ComposerModels, tracing: TracingRuntime) -> TableDescriber:
    if models.language_model is None:
        return TemplateTableDescriber(tracing=tracing)
    return LanguageModelTableDescriber(language_model=models.language_model, tracing=tracing)


def build_table_profile_author(
    strategy: TabularStrategy, *, models: ComposerModels, tracing: TracingRuntime
) -> TableProfileAuthor | None:
    if strategy is TabularStrategy.ROWS_AS_TEXT:
        return None
    return TableProfileAuthor(describer=_table_describer(models, tracing))
