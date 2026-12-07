from collections.abc import Sequence

from rag_sdk.answering.base import AnswerGenerator
from rag_sdk.answering.schemas import AnswerRequest
from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.strategies.run import StrategyRun
from rag_sdk.strategies.schemas import RAGQuery, StrategyOutcome

ANSWER_STEP_NAME = "answer.synthesize"


def answer_with(
    answer_generator: AnswerGenerator,
    query: RAGQuery,
    chunks: Sequence[RetrievedChunk],
    run: StrategyRun,
) -> StrategyOutcome:
    selected_chunks = tuple(chunks)
    with run.stage(ANSWER_STEP_NAME, input=query.query) as stage:
        answer = answer_generator.generate(
            AnswerRequest(question=query.query, chunks=selected_chunks)
        )
        run.add_usage(answer.usage)
        stage.detail({"passages": len(selected_chunks)})
    return StrategyOutcome(answer=answer.text, chunks=selected_chunks)
