from enum import StrEnum

from ragson_sdk.core.schemas import FrozenModel, JsonObject


class PromptName(StrEnum):
    RERANK_LLM_LISTWISE = "rerank.llm_listwise"
    RERANK_EVIDENCE_JUDGE = "rerank.evidence_judge"
    ANSWER_GENERATE = "answer.generate"
    ANSWER_CITE_FIRST = "answer.cite_first"
    ANSWER_FORCED = "answer.forced"
    ANSWER_SEARCH_TOOL = "answer.search_tool"
    AGENT_NAVIGATE = "agent.navigate"
    AGENT_NAVIGATE_WITHOUT_GRAPH = "agent.navigate_without_graph"
    ENRICH_REWRITE = "enrich.rewrite"
    ENRICH_DECOMPOSE = "enrich.decompose"
    ENRICH_EXPAND = "enrich.expand"
    ENRICH_HYPOTHETICAL_ANSWER = "enrich.hypothetical_answer"
    AUTHORING_FOLDER_PLAN = "authoring.folder_plan"
    AUTHORING_FILE_CATALOGUE = "authoring.file_catalogue"
    INGEST_CHUNK_CONTEXT = "ingest.chunk_context"
    ENTITY_GRAPH_ENTITIES = "entity_graph.entities"
    ENTITY_GRAPH_FACTS = "entity_graph.facts"
    RETRIEVAL_FACT_FILTER = "retrieval.fact_filter"
    CONVERSION_PAGE_TRANSCRIPTION = "conversion.page_transcription"
    TESTSET_TEST_PLAN = "testset.test_plan"
    TESTSET_CASE_WRITING = "testset.case_writing"
    TESTSET_IMAGE_CASE_WRITING = "testset.image_case_writing"
    TESTSET_IMAGE_CASE_CHECK = "testset.image_case_check"


class ExamplePair(FrozenModel):
    example_input: JsonObject
    example_output: str
