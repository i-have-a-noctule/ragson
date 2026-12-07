from enum import StrEnum

from rag_sdk.core.schemas import FrozenModel, JsonObject


class PromptName(StrEnum):
    RERANK_LLM_LISTWISE = "rerank.llm_listwise"
    RERANK_EVIDENCE_JUDGE = "rerank.evidence_judge"
    ANSWER_GENERATE = "answer.generate"
    ANSWER_CITE_FIRST = "answer.cite_first"
    ANSWER_FORCED = "answer.forced"
    AGENTIC_NAVIGATE = "agent.navigate"
    AGENTIC_NAVIGATE_WITHOUT_GRAPH = "agent.navigate_without_graph"
    RETRIEVE_QUERY_VARIANTS = "retrieve.query_variants"
    QUERY_HYPOTHETICAL_ANSWER = "retrieve.hypothetical_answer"
    AUTHORING_FOLDER_PLAN = "authoring.folder_plan"
    AUTHORING_CONCEPT_PLAN = "authoring.concept_plan"
    AUTHORING_TABLE_SUBJECT = "authoring.table_subject"
    DATASET_TEST_PLAN = "dataset.test_plan"
    DATASET_CASE_WRITING = "dataset.case_writing"


class ExamplePair(FrozenModel):
    example_input: JsonObject
    example_output: str
