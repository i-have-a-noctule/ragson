from rag_sdk.strategies.base import RetrieveAndAnswerStrategy
from rag_sdk.strategies.pipeline import ANSWER, FUSION, SELECT, ModelCallSpec, PipelineStageSpec

QUESTION_VARIANTS = PipelineStageSpec(
    id="variants",
    label="Question variants",
    kind="model",
    model_call=ModelCallSpec(
        role="once", does="Rewrites the question several ways before any search runs."
    ),
    parameter_names=("query_transformer", "variant_count", "include_original_query"),
)
VECTOR_PER_VARIANT = PipelineStageSpec(
    id="vector",
    label="Vector \N{MULTIPLICATION SIGN} n",
    kind="retrieval",
    parameter_names=("retriever_candidate_count",),
)


class MultiQueryRAGStrategy(RetrieveAndAnswerStrategy):
    name = "multi_query"
    label = "Multi-query"
    short_label = "Multi-Q"
    description = "The LLM rewrites the question several ways and the results are fused."
    pipeline = (
        (QUESTION_VARIANTS,),
        (VECTOR_PER_VARIANT,),
        (FUSION,),
        (SELECT,),
        (ANSWER,),
    )
