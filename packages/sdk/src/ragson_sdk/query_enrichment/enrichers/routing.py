from collections.abc import Mapping
from typing import ClassVar, override

from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.query_enrichment.base import QueryEnricher
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
    RoutingSettings,
)
from ragson_sdk.tracing.base import TracingRuntime

QUESTION_CONTEXT_KEY = "question"
FOLDER_QUESTION_PREFIX = "folder:"


def folder_question_id(root_folder: str) -> str:
    return f"{FOLDER_QUESTION_PREFIX}{root_folder}"


def folder_question(root_folder: str) -> DecisionQuestion:
    return DecisionQuestion(
        question_id=folder_question_id(root_folder),
        instructions=(
            f"Does answering `{QUESTION_CONTEXT_KEY}` need documents from the folder "
            f"'{root_folder}'?"
        ),
        criteria={
            "true": f"The answer is likely written in documents under '{root_folder}'.",
            "false": f"Documents under '{root_folder}' are about other topics.",
        },
    )


def chosen_folders(
    probability_by_folder: Mapping[str, float], settings: RoutingSettings
) -> tuple[str, ...]:
    """The likeliest folders that pass the threshold; empty means search the whole index."""
    passing_folders = [
        (probability, root_folder)
        for root_folder, probability in probability_by_folder.items()
        if probability >= settings.minimum_probability
    ]
    likeliest_first = sorted(passing_folders, key=lambda folder: (-folder[0], folder[1]))
    return tuple(root_folder for _, root_folder in likeliest_first[: settings.maximum_folders])


class RootFolderRouter(QueryEnricher):
    """Asks the decision model which root folders of the knowledge base hold the answer."""

    name: ClassVar[EnrichmentTechnique] = EnrichmentTechnique.ROUTING

    def __init__(
        self,
        *,
        decision_model: DecisionModel,
        settings: RoutingSettings,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._decision_model = decision_model
        self._settings = settings

    @property
    @override
    def model_name(self) -> str:
        return self._decision_model.model_name

    @override
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        available_root_folders = request.available_root_folders
        if not available_root_folders:
            return EnrichmentResult(plan=request.plan)
        decision = await self._decision_model.decide(
            DecisionRequest(
                context={QUESTION_CONTEXT_KEY: request.plan.question},
                questions=tuple(map(folder_question, available_root_folders)),
            )
        )
        probability_by_folder = {
            root_folder: decision.probabilities[folder_question_id(root_folder)]
            for root_folder in available_root_folders
        }
        routed_plan = request.plan.model_copy(
            update={"root_folders": chosen_folders(probability_by_folder, self._settings)}
        )
        return EnrichmentResult(plan=routed_plan, usage=decision.usage)
