from collections.abc import Sequence

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.latency import measure_latency
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.strategies.prompts import AnswerPrompt, answer_prompt_request
from rag_sdk.strategies.run import StrategyRun
from rag_sdk.strategies.schemas import AnswerRequest, GeneratedAnswer, RAGQuery, StrategyOutcome

ANSWER_STEP_NAME = "answer.synthesize"


class AnswerGenerator:
    def __init__(self, *, language_model: LanguageModel) -> None:
        self._language_model = language_model
        self._prompt = AnswerPrompt()

    @property
    def model_name(self) -> str:
        return self._language_model.model_name

    def generate(self, request: AnswerRequest) -> GeneratedAnswer:
        prompt_request = answer_prompt_request(request.question, request.chunks)
        with measure_latency("answer_generation"):
            completion = self._language_model.complete(
                CompletionRequest(
                    messages=(ChatMessage.user(self._prompt.generate(prompt_request)),),
                    prompt_name=self._prompt.name.value,
                )
            )
        return GeneratedAnswer(text=completion.text, usage=completion.usage)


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
