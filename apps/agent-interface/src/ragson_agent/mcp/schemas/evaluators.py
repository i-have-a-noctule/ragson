from typing import Literal

from pydantic import Field

from ragson_agent.mcp.schemas.common import ApiReadModel, ToolOutput

EvaluatorSource = Literal["built_in", "saved"]
# Mirrors the server limit of evaluators per experiment.
MAXIMUM_EXPERIMENT_EVALUATORS = 8


class EvaluatorInput(ToolOutput):
    name: str = Field(min_length=1)
    description: str = ""
    instruction: str = Field(
        min_length=1,
        description=(
            "What the decision model checks in one answer. It can hold {{question}}, "
            "{{answer}} (without citations), {{cited_answer}}, {{passages}}, "
            "{{expected_answer}}, {{category}} and {{expected_sources}}."
        ),
    )
    pass_criterion: str = Field(min_length=1, description="When the answer passes.")
    fail_criterion: str = Field(min_length=1, description="When the answer fails.")


class EvaluatorEntryView(ApiReadModel):
    evaluator_id: str
    source: EvaluatorSource
    name: str
    version: str


class EvaluatorListView(ApiReadModel):
    evaluators: list[EvaluatorEntryView]


class EvaluatorChoice(ToolOutput):
    source: EvaluatorSource
    evaluator_id: str


class EvaluatorReport(ToolOutput):
    evaluator_id: str
    source: EvaluatorSource
    name: str
    version: str
    ui_url: str
    next_step: str
