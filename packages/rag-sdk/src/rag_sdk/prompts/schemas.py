from enum import StrEnum

from rag_sdk.core.schemas import FrozenModel, JsonObject


class PromptName(StrEnum):
    RERANK_LLM_LISTWISE = "rerank.llm_listwise"
    RERANK_EVIDENCE_JUDGE = "rerank.evidence_judge"
    ANSWER_GENERATE = "answer.generate"
    ANSWER_FORCED = "answer.forced"
    AGENTIC_NAVIGATE = "agent.navigate"
    AGENTIC_NAVIGATE_WITHOUT_GRAPH = "agent.navigate_without_graph"
    RETRIEVE_QUERY_VARIANTS = "retrieve.query_variants"


class ExamplePair(FrozenModel):
    example_input: JsonObject
    example_output: str
