from typing import override

from pydantic_ai.exceptions import AgentRunError
from pydantic_ai.usage import UsageLimits

from ragson_sdk.authoring.errors import AgentPlanError
from ragson_sdk.authoring.planning import ConceptPlanner
from ragson_sdk.authoring.schemas import (
    ConceptPlannerName,
    FileCatalogue,
    FileCatalogueRequest,
    FolderPlan,
    FolderPlanRequest,
)
from ragson_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.agents.bundle_authoring.agents import file_catalogue_agent, folder_plan_agent
from ragson_server.agents.bundle_authoring.prompts import FileCataloguePrompt, FolderPlanPrompt
from ragson_server.agents.cancellation import keep_cancellation
from ragson_server.config import Settings

FOLDER_PLAN_STEP = "plan the folders"
CATALOGUE_STEP = "catalogue the files"


class AgentConceptPlanner(ConceptPlanner):
    name = ConceptPlannerName.AGENT

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        settings: Settings,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._settings = settings
        self._folder_prompt = FolderPlanPrompt()
        self._catalogue_prompt = FileCataloguePrompt()

    @override
    async def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        model = LanguageModelAgentModel(
            language_model=self._language_model,
            prompt_name=self._folder_prompt.name,
            prompt_version=self._folder_prompt.version(request),
        )
        agent = folder_plan_agent(
            model,
            instructions=self._folder_prompt.instruction(request),
            output_retries=self._settings.agent_output_retries,
        )
        try:
            run = await keep_cancellation(
                agent.run(self._folder_prompt.data(request), usage_limits=self._usage_limits())
            )
        except AgentRunError as error:
            raise AgentPlanError(step=FOLDER_PLAN_STEP, reason=str(error)) from error
        return FolderPlan(folders=run.output.folders, usage=model.usage)

    @override
    async def _catalogue(self, request: FileCatalogueRequest) -> FileCatalogue:
        model = LanguageModelAgentModel(
            language_model=self._language_model,
            prompt_name=self._catalogue_prompt.name,
            prompt_version=self._catalogue_prompt.version(request),
        )
        agent = file_catalogue_agent(
            model,
            instructions=self._catalogue_prompt.instruction(request),
            output_retries=self._settings.agent_output_retries,
        )
        try:
            run = await keep_cancellation(
                agent.run(self._catalogue_prompt.data(request), usage_limits=self._usage_limits())
            )
        except AgentRunError as error:
            raise AgentPlanError(step=CATALOGUE_STEP, reason=str(error)) from error
        return FileCatalogue(files=run.output.files, usage=model.usage)

    def _usage_limits(self) -> UsageLimits:
        return UsageLimits(request_limit=self._settings.agent_request_limit)
