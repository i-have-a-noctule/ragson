from collections.abc import Awaitable, Callable
from functools import partial
from typing import Protocol

from pydantic_ai import Agent, AgentRunResult, BinaryContent
from pydantic_ai.usage import UsageLimits

from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.schemas import ImagePart
from ragson_sdk.prompts.base import Prompt
from ragson_server.agents.testset_generation.agents import (
    image_case_check_agent,
    image_case_writing_agent,
)
from ragson_server.agents.testset_generation.prompts import ImageCasePrompt, ImageCheckPrompt
from ragson_server.agents.testset_generation.schemas import (
    GeneratedCase,
    ImageCasePromptRequest,
    ImageCheckPromptRequest,
    ImageSource,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.schemas import QueryType


class ModelCallRunner(Protocol):
    """Runs one agent call with the slot of its connection and the waits for its rate limit."""

    async def __call__[Result](self, call: Callable[[], Awaitable[Result]]) -> Result: ...


class AgentBuilder[Output](Protocol):
    def __call__(
        self, model: LanguageModelAgentModel, *, instructions: str, output_retries: int
    ) -> Agent[None, Output]: ...


class ImageCaseWriter:
    """Writes one question from one image, then checks its answer with a second look."""

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        settings: Settings,
        run_call: ModelCallRunner,
        record_usage: Callable[[ModelUsage], None],
    ) -> None:
        self._language_model = language_model
        self._settings = settings
        self._run_call = run_call
        self._record_usage = record_usage

    async def case_of(
        self, source: ImageSource, image: ImagePart, *, persona: str, style: str
    ) -> GeneratedCase | None:
        """None when the image shows no fact to ask about, or the second look disagrees."""
        written = await self._output_of(
            image_case_writing_agent,
            ImageCasePrompt(),
            ImageCasePromptRequest(file_name=source.asset_path, persona=persona, style=style),
            image,
        )
        if written.question is None or written.expected_answer is None:
            return None
        check = await self._output_of(
            image_case_check_agent,
            ImageCheckPrompt(),
            ImageCheckPromptRequest(
                question=written.question, expected_answer=written.expected_answer
            ),
            image,
        )
        if not check.agrees:
            return None
        return GeneratedCase(
            query_type=QueryType.IMAGE,
            question=written.question,
            expected_answer=written.expected_answer,
            expected_source_paths=(source.concept_path,),
            source_page=source.page_number,
        )

    async def _output_of[Output](
        self,
        agent_builder: AgentBuilder[Output],
        prompt: Prompt,
        prompt_request: FrozenModel,
        image: ImagePart,
    ) -> Output:
        model = LanguageModelAgentModel(
            language_model=self._language_model,
            prompt_name=prompt.name,
            prompt_version=prompt.version(prompt_request),
        )
        agent = agent_builder(
            model,
            instructions=prompt.instruction(prompt_request),
            output_retries=self._settings.agent_output_retries,
        )
        agent_run: Callable[[], Awaitable[AgentRunResult[Output]]] = partial(
            agent.run,
            [
                prompt.data(prompt_request),
                BinaryContent(data=image.data, media_type=image.media_type),
            ],
            usage_limits=UsageLimits(request_limit=self._settings.agent_request_limit),
        )
        try:
            return (await self._run_call(agent_run)).output
        finally:
            self._record_usage(model.usage)
