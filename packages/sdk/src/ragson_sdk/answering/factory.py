from collections.abc import Mapping

from ragson_sdk.answering.base import AnswerGenerator
from ragson_sdk.answering.generators.cite_first import CiteFirstAnswerGenerator
from ragson_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from ragson_sdk.answering.schemas import AnswerGeneratorName
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.tracing.base import TracingRuntime

ANSWER_GENERATOR_CLASSES: Mapping[AnswerGeneratorName, type[AnswerGenerator]] = {
    generator_class.name: generator_class
    for generator_class in (SinglePromptAnswerGenerator, CiteFirstAnswerGenerator)
}


def build_answer_generator(
    name: AnswerGeneratorName,
    *,
    language_model: LanguageModel,
    temperature: float | None = None,
    approach_text: str = "",
    tracing: TracingRuntime | None = None,
) -> AnswerGenerator:
    return ANSWER_GENERATOR_CLASSES[name](
        language_model=language_model,
        temperature=temperature,
        approach_text=approach_text,
        tracing=tracing,
    )
