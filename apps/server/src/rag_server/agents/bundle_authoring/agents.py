from pydantic_ai import Agent

from rag_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from rag_server.agents.bundle_authoring.schemas import ConceptCatalogueOutput, FolderPlanOutput


def folder_plan_agent(
    model: LanguageModelAgentModel, *, output_retries: int
) -> Agent[None, FolderPlanOutput]:
    return Agent(
        model,
        output_type=FolderPlanOutput,
        retries={"output": output_retries},
        name="authoring.folder_plan",
    )


def concept_catalogue_agent(
    model: LanguageModelAgentModel, *, output_retries: int
) -> Agent[None, ConceptCatalogueOutput]:
    return Agent(
        model,
        output_type=ConceptCatalogueOutput,
        retries={"output": output_retries},
        name="authoring.concept_catalogue",
    )
