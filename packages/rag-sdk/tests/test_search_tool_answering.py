from dataclasses import dataclass, field
from typing import override

from rag_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from rag_sdk.chunks.schemas import ConceptAttributes, KnowledgeBaseVocabulary, RetrievedChunk
from rag_sdk.language_models.schemas import CompletionResult, ToolCall
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from rag_sdk.strategies.agent_tools.base import AgentToolContext
from rag_sdk.strategies.agent_tools.search import SearchTool
from rag_sdk.strategies.agentic_toolbox import AgenticToolbox
from rag_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from rag_sdk.strategies.schemas import RAGQuery
from rag_sdk.strategies.search_tool_answering import SearchToolAnswering
from rag_sdk.testing.language_models import FakeLanguageModel

QUESTION = "How many days does a refund take, and who approves it?"
VOCABULARY = KnowledgeBaseVocabulary(tags=("billing", "hr"), root_folders=("policies",))


def chunk(chunk_id: str, tags: tuple[str, ...]) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="docs",
        concept_path=f"policies/{chunk_id}.md",
        ordinal=0,
        text=f"{chunk_id} text",
        content_hash=chunk_id,
        score=0.8,
        concept=ConceptAttributes(title=chunk_id.title(), tags=tags),
    )


@dataclass
class TaggedRetriever(Retriever):
    requests: list[RetrievalRequest] = field(default_factory=list[RetrievalRequest])
    name = RetrieverName.VECTOR

    def __post_init__(self) -> None:
        super().__init__()

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        self.requests.append(request)
        return Ranking(candidates=(chunk("refund", ("billing",)), chunk("vacation", ("hr",))))


def search_call(call_id: str, arguments: dict) -> CompletionResult:
    return CompletionResult(
        content=None, tool_calls=(ToolCall(call_id=call_id, name="search", arguments=arguments),)
    )


def tool_mode_strategy(
    language_model: FakeLanguageModel, retriever: Retriever
) -> SimpleRAGStrategy:
    return SimpleRAGStrategy(
        retriever=retriever,
        answer_generator=SinglePromptAnswerGenerator(language_model=language_model),
        top_k=5,
        search_tool=SearchToolAnswering(
            language_model=language_model,
            vocabulary=VOCABULARY,
            max_searches=3,
            temperature=None,
        ),
    )


def test_the_answer_model_searches_twice_then_answers_from_what_it_found():
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        search_call("1", {"query": "refund days", "filters": {"tags": ["billing"]}}),
        search_call("2", {"query": "refund approver"}),
        CompletionResult(content="Ten days [policies/refund.md]."),
    ]
    retriever = TaggedRetriever()

    result = tool_mode_strategy(language_model, retriever).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    tool_calls = [stage for stage in result.audit if stage.kind == "tool_call"]
    assert [stage.tool_arguments for stage in tool_calls] == [
        {"query": "refund days", "filters": {"tags": ["billing"]}},
        {"query": "refund approver"},
    ]
    assert [request.query for request in retriever.requests] == ["refund days", "refund approver"]
    assert [chunk.chunk_id for chunk in tool_calls[0].passages] == ["refund"]
    assert result.query == QUESTION
    assert result.answer == "Ten days [policies/refund.md]."
    assert {chunk.chunk_id for chunk in result.chunks} == {"refund", "vacation"}
    assert result.audit[-1].kind == "answer"


def test_at_the_search_cap_the_forced_prompt_answers():
    language_model = FakeLanguageModel()
    language_model.tool_script = [search_call(str(turn), {"query": "refund"}) for turn in range(3)]

    result = tool_mode_strategy(language_model, TaggedRetriever()).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    prompts = [stage.prompt.prompt_name for stage in result.audit if stage.prompt is not None]
    assert prompts == ["answer.search_tool", "answer.forced"]
    assert sum(1 for stage in result.audit if stage.kind == "tool_call") == 3


def test_an_unknown_tag_is_a_tool_error_text_and_a_known_tag_filters_the_search():
    retriever = TaggedRetriever()
    toolbox = AgenticToolbox(
        tools=(
            SearchTool(search_retriever=retriever, search_result_count=5, vocabulary=VOCABULARY),
        ),
        context=AgentToolContext(knowledge_base_ids=("docs",), index_id="default"),
        max_tool_result_characters=2_000,
    )

    unknown = toolbox.execute(
        ToolCall(
            call_id="1", name="search", arguments={"query": "x", "filters": {"tags": ["sales"]}}
        )
    )
    billing = toolbox.execute(
        ToolCall(
            call_id="2", name="search", arguments={"query": "x", "filters": {"tags": ["billing"]}}
        )
    )

    assert unknown.text.startswith("invalid arguments for search")
    assert "unknown tags: sales" in unknown.text
    assert [found.chunk_id for found in billing.touched_chunks] == ["refund"]
