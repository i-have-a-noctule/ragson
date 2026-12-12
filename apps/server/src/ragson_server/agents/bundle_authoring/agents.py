from pydantic_ai import Agent

from ragson_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from ragson_server.agents.bundle_authoring.schemas import FileCatalogueOutput, FolderPlanOutput


def folder_plan_agent(
    model: LanguageModelAgentModel, *, instructions: str, output_retries: int
) -> Agent[None, FolderPlanOutput]:
    return Agent(
        model,
        instructions=instructions,
        output_type=FolderPlanOutput,
        retries={"output": output_retries},
        name="authoring.folder_plan",
    )


def file_catalogue_agent(
    model: LanguageModelAgentModel, *, instructions: str, output_retries: int
) -> Agent[None, FileCatalogueOutput]:
    return Agent(
        model,
        instructions=instructions,
        output_type=FileCatalogueOutput,
        retries={"output": output_retries},
        name="authoring.file_catalogue",
    )
