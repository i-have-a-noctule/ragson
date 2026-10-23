from pydantic_ai import Agent

from rag_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from rag_server.agents.dataset_generation.schemas import CaseBatchOutput, PlannerOutput
from rag_server.agents.dataset_generation.tools import PLANNING_TOOLS, PlanningDeps


def planning_agent(
    model: LanguageModelAgentModel, *, output_retries: int
) -> Agent[PlanningDeps, PlannerOutput]:
    return Agent(
        model,
        deps_type=PlanningDeps,
        output_type=PlannerOutput,
        retries={"output": output_retries},
        tools=PLANNING_TOOLS,
        name="dataset.test_plan",
    )


def case_writing_agent(
    model: LanguageModelAgentModel, *, output_retries: int
) -> Agent[None, CaseBatchOutput]:
    return Agent(
        model,
        output_type=CaseBatchOutput,
        retries={"output": output_retries},
        name="dataset.case_writing",
    )
