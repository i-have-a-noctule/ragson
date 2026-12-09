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
    ENRICH_REWRITE = "enrich.rewrite"
    ENRICH_DECOMPOSE = "enrich.decompose"
    ENRICH_EXPAND = "enrich.expand"
    ENRICH_HYPOTHETICAL_ANSWER = "enrich.hypothetical_answer"
    AUTHORING_FOLDER_PLAN = "authoring.folder_plan"
    AUTHORING_FILE_CATALOGUE = "authoring.file_catalogue"
    TESTSET_TEST_PLAN = "testset.test_plan"
    TESTSET_CASE_WRITING = "testset.case_writing"


class ExamplePair(FrozenModel):
    example_input: JsonObject
    example_output: str
