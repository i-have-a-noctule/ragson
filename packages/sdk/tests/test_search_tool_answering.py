from dataclasses import dataclass, field
from typing import override

from ragson_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from ragson_sdk.chunks.schemas import (
    ConceptAttributes,
    ConceptFilter,
    KnowledgeBaseVocabulary,
    RetrievedChunk,
)
from ragson_sdk.language_models.schemas import CompletionResult, ToolCall
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.search import SearchTool
from ragson_sdk.strategies.agent_tools.search_filters import search_scope
from ragson_sdk.strategies.agentic_toolbox import AgenticToolbox
from ragson_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from ragson_sdk.strategies.schemas import RAGQuery
from ragson_sdk.strategies.search_tool_answering import NO_SEARCH_LEFT, SearchToolAnswering
from ragson_sdk.testing.language_models import FakeLanguageModel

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
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        self.requests.append(request)
        return Ranking(candidates=(chunk("refund", ("billing",)), chunk("vacation", ("hr",))))


def search_call(call_id: str, arguments: dict) -> CompletionResult:
    return CompletionResult(
        content=None, tool_calls=(ToolCall(call_id=call_id, name="search", arguments=arguments),)
    )


def tool_mode_strategy(
    language_model: FakeLanguageModel, retriever: Retriever, *, passage_budget: int = 5
) -> SimpleRAGStrategy:
    return SimpleRAGStrategy(
        retriever=retriever,
        answer_generator=SinglePromptAnswerGenerator(language_model=language_model),
        top_k=passage_budget,
        search_tool=SearchToolAnswering(
            language_model=language_model,
            vocabulary=VOCABULARY,
            max_searches=3,
            passage_budget=passage_budget,
            temperature=None,
        ),
    )


async def test_each_search_returns_only_new_passages_and_the_answer_reads_them_best_first():
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        search_call("1", {"query": "refund days", "filters": {"tags": ["billing"]}}),
        search_call("2", {"query": "refund approver"}),
        CompletionResult(content="Ten days [policies/refund.md]."),
    ]
    retriever = TaggedRetriever()

    result = await tool_mode_strategy(language_model, retriever).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    tool_calls = [stage for stage in result.audit if stage.kind == "tool_call"]
    assert [stage.tool_arguments for stage in tool_calls] == [
        {"query": "refund days", "filters": {"tags": ["billing"]}},
        {"query": "refund approver"},
    ]
    assert [request.query for request in retriever.requests] == ["refund days", "refund approver"]
    assert [chunk.chunk_id for chunk in tool_calls[0].passages] == ["refund"]
    assert [chunk.chunk_id for chunk in tool_calls[1].passages] == ["vacation"]
    second_search_reply = language_model.requests[2].messages[-1].content or ""
    assert "refund text" not in second_search_reply
    assert "vacation text" in second_search_reply
    assert result.query == QUESTION
    assert result.answer == "Ten days [policies/refund.md]."
    assert [chunk.chunk_id for chunk in result.chunks] == ["refund", "vacation"]
    assert result.audit[-1].kind == "answer"
    assert [stage.kind for stage in result.audit[:3]] == ["prompt", "tool_call", "retrieve"]


async def test_at_the_search_cap_the_forced_prompt_answers():
    language_model = FakeLanguageModel()
    language_model.tool_script = [search_call(str(turn), {"query": "refund"}) for turn in range(3)]

    result = await tool_mode_strategy(language_model, TaggedRetriever()).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    prompts = [stage.prompt.prompt_name for stage in result.audit if stage.prompt is not None]
    assert prompts == ["answer.search_tool", "answer.forced"]
    assert sum(1 for stage in result.audit if stage.kind == "tool_call") == 3


async def test_an_unknown_tag_is_a_tool_error_text_and_a_known_tag_filters_the_search():
    retriever = TaggedRetriever()
    toolbox = AgenticToolbox(
        tools=(
            SearchTool(search_retriever=retriever, search_result_count=5, vocabulary=VOCABULARY),
        ),
        context=AgentToolContext(knowledge_base_ids=("docs",), index_id="default"),
    )

    unknown = await toolbox.execute(
        ToolCall(
            call_id="1", name="search", arguments={"query": "x", "filters": {"tags": ["sales"]}}
        )
    )
    billing = await toolbox.execute(
        ToolCall(
            call_id="2", name="search", arguments={"query": "x", "filters": {"tags": ["billing"]}}
        )
    )

    assert unknown.text.startswith("invalid arguments for search")
    assert "unknown tags: sales" in unknown.text
    assert [found.chunk_id for found in billing.touched_chunks] == ["refund"]


def test_the_model_filter_narrows_the_run_filter_at_the_store():
    run_filter = ConceptFilter(root_folders=("policies",))

    narrowed = search_scope(ConceptFilter(tags=("hr",)), run_filter)
    excluded = search_scope(ConceptFilter(root_folders=("blog",)), run_filter)

    assert narrowed.concept_filter == ConceptFilter(root_folders=("policies",), tags=("hr",))
    assert excluded.matches_nothing
    assert search_scope(None, run_filter).concept_filter == run_filter


async def test_a_call_to_an_unknown_tool_does_not_use_a_search():
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        CompletionResult(
            content=None, tool_calls=(ToolCall(call_id="1", name="read_file", arguments={}),)
        ),
        search_call("2", {"query": "refund"}),
        CompletionResult(content="Ten days."),
    ]
    strategy = tool_mode_strategy(language_model, TaggedRetriever())

    result = await strategy.execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    assert result.answer == "Ten days."
    assert sum(1 for stage in result.audit if stage.kind == "tool_call") == 1


class EmptyRetriever(TaggedRetriever):
    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        return Ranking(candidates=())


async def test_an_answer_written_after_a_search_is_not_marked_refused():
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        search_call("1", {"query": "refund days"}),
        CompletionResult(content="Ten days [policies/refund.md]."),
    ]

    result = await tool_mode_strategy(language_model, TaggedRetriever()).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    assert result.refused is False


async def test_an_answer_written_without_any_passage_is_marked_refused():
    language_model = FakeLanguageModel()
    language_model.tool_script = [CompletionResult(content="Ten days.")]

    tool_mode = await tool_mode_strategy(language_model, TaggedRetriever()).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )
    injected = await SimpleRAGStrategy(
        retriever=EmptyRetriever(),
        answer_generator=SinglePromptAnswerGenerator(language_model=FakeLanguageModel()),
        top_k=5,
    ).execute(RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",)))

    assert (tool_mode.refused, tool_mode.chunks) == (True, ())
    assert (injected.refused, injected.chunks) == (True, ())


async def test_the_searches_share_the_passage_budget_then_no_search_is_left():
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        search_call("1", {"query": "refund"}),
        search_call("2", {"query": "vacation"}),
        CompletionResult(content="Ten days."),
    ]
    retriever = TaggedRetriever()

    result = await tool_mode_strategy(language_model, retriever, passage_budget=1).execute(
        RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))
    )

    assert [chunk.chunk_id for chunk in result.chunks] == ["refund"]
    assert len(retriever.requests) == 1
    assert language_model.requests[2].messages[-1].content == NO_SEARCH_LEFT
