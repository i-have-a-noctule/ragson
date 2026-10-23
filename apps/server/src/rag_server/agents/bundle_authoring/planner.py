from pydantic_ai.exceptions import AgentRunError
from pydantic_ai.usage import UsageLimits
from typing_extensions import override

from rag_sdk.authoring.errors import AgentPlanError
from rag_sdk.authoring.planning import ConceptPlanner
from rag_sdk.authoring.schemas import (
    ConceptCatalogue,
    ConceptCatalogueRequest,
    ConceptPlannerName,
    FolderPlan,
    FolderPlanRequest,
)
from rag_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.tracing.base import TracingRuntime
from rag_server.agents.bundle_authoring.agents import concept_catalogue_agent, folder_plan_agent
from rag_server.agents.bundle_authoring.prompts import ConceptCataloguePrompt, FolderPlanPrompt
from rag_server.config import Settings

FOLDER_PLAN_STEP = "plan the folders"
CATALOGUE_STEP = "catalogue the sections"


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
        self._catalogue_prompt = ConceptCataloguePrompt()

    @override
    def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        model = LanguageModelAgentModel(
            language_model=self._language_model, prompt_name=self._folder_prompt.name
        )
        agent = folder_plan_agent(model, output_retries=self._settings.agent_output_retries)
        try:
            run = agent.run_sync(
                self._folder_prompt.generate(request), usage_limits=self._usage_limits()
            )
        except AgentRunError as error:
            raise AgentPlanError(step=FOLDER_PLAN_STEP, reason=str(error)) from error
        return FolderPlan(folders=run.output.folders, usage=model.usage)

    @override
    def _catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue:
        model = LanguageModelAgentModel(
            language_model=self._language_model, prompt_name=self._catalogue_prompt.name
        )
        agent = concept_catalogue_agent(model, output_retries=self._settings.agent_output_retries)
        try:
            run = agent.run_sync(
                self._catalogue_prompt.generate(request), usage_limits=self._usage_limits()
            )
        except AgentRunError as error:
            raise AgentPlanError(step=CATALOGUE_STEP, reason=str(error)) from error
        return ConceptCatalogue(concepts=run.output.concepts, usage=model.usage)

    def _usage_limits(self) -> UsageLimits:
        return UsageLimits(request_limit=self._settings.agent_request_limit)
