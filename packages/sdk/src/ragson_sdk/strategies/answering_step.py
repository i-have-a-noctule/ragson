from collections.abc import Sequence

from ragson_sdk.answering.base import AnswerGenerator
from ragson_sdk.answering.schemas import AnswerRequest
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.strategies.audit import answer_stage, prompt_stage
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import RAGQuery, StrategyOutcome

ANSWER_STEP_NAME = "answer.synthesize"


async def answer_with(
    answer_generator: AnswerGenerator,
    query: RAGQuery,
    chunks: Sequence[RetrievedChunk],
    run: StrategyRun,
) -> StrategyOutcome:
    selected_chunks = tuple(chunks)
    with run.stage(ANSWER_STEP_NAME, input=query.query) as stage:
        answer = await answer_generator.generate(
            AnswerRequest(question=query.query, chunks=selected_chunks)
        )
        run.add_usage(answer.usage)
        stage.detail({"passages": len(selected_chunks)})
    if answer.sent_prompt is not None:
        run.audit_stage(prompt_stage(answer.sent_prompt))
    run.audit_stage(
        answer_stage(
            ANSWER_STEP_NAME,
            answer.text,
            latency_ms=run.last_step_latency_ms,
            evidence=selected_chunks,
            model=answer_generator.model_name,
            usage=answer.usage,
        )
    )
    return StrategyOutcome(answer=answer.text, chunks=selected_chunks, refused=not selected_chunks)
