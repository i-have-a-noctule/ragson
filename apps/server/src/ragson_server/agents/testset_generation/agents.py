from pydantic_ai import Agent

from ragson_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from ragson_server.agents.testset_generation.schemas import CaseBatchOutput, PlannerOutput
from ragson_server.agents.testset_generation.tools import PLANNING_TOOLS, PlanningDeps


def planning_agent(
    model: LanguageModelAgentModel, *, instructions: str, output_retries: int
) -> Agent[PlanningDeps, PlannerOutput]:
    return Agent(
        model,
        instructions=instructions,
        deps_type=PlanningDeps,
        output_type=PlannerOutput,
        retries={"output": output_retries},
        tools=PLANNING_TOOLS,
        name="testset.test_plan",
    )


def case_writing_agent(
    model: LanguageModelAgentModel, *, instructions: str, output_retries: int
) -> Agent[None, CaseBatchOutput]:
    return Agent(
        model,
        instructions=instructions,
        output_type=CaseBatchOutput,
        retries={"output": output_retries},
        name="testset.case_writing",
    )
