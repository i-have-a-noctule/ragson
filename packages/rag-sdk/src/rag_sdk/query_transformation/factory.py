from collections.abc import Mapping

from rag_sdk.language_models.base import LanguageModel
from rag_sdk.query_transformation.base import QueryTransformer
from rag_sdk.query_transformation.schemas import QueryTransformerName
from rag_sdk.query_transformation.transformers.hypothetical_answer import (
    HypotheticalAnswerTransformer,
)
from rag_sdk.query_transformation.transformers.multi_query import MultiQueryTransformer
from rag_sdk.tracing.base import TracingRuntime

QUERY_TRANSFORMER_CLASSES: Mapping[QueryTransformerName, type[QueryTransformer]] = {
    transformer_class.name: transformer_class
    for transformer_class in (MultiQueryTransformer, HypotheticalAnswerTransformer)
}


def build_query_transformer(
    name: QueryTransformerName,
    *,
    language_model: LanguageModel,
    tracing: TracingRuntime | None = None,
) -> QueryTransformer:
    return QUERY_TRANSFORMER_CLASSES[name](language_model=language_model, tracing=tracing)
