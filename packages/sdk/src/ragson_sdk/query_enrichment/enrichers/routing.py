from collections.abc import Mapping, Sequence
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
FOLDER_KEY_PREFIX = "folder_"


def folder_key(position: int) -> str:
    return f"{FOLDER_KEY_PREFIX}{position}"


def folder_keys(root_folders: Sequence[str]) -> dict[str, str]:
    """Each folder by its key, because a folder name is data, never instruction text."""
    return {
        folder_key(position): root_folder
        for position, root_folder in enumerate(root_folders, start=1)
    }


def folder_question(key: str) -> DecisionQuestion:
    return DecisionQuestion(
        question_id=key,
        instructions=(
            f"Does answering `{QUESTION_CONTEXT_KEY}` need documents from the folder named `{key}`?"
        ),
        criteria={
            "true": f"The answer is likely written in documents under the folder `{key}`.",
            "false": f"Documents under the folder `{key}` are about other topics.",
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
        folder_by_key = folder_keys(available_root_folders)
        decision = await self._decision_model.decide(
            DecisionRequest(
                context={QUESTION_CONTEXT_KEY: request.plan.question, **folder_by_key},
                questions=tuple(map(folder_question, folder_by_key)),
            )
        )
        probability_by_folder = {
            root_folder: decision.probabilities[key] for key, root_folder in folder_by_key.items()
        }
        routed_plan = request.plan.model_copy(
            update={"root_folders": chosen_folders(probability_by_folder, self._settings)}
        )
        return EnrichmentResult(plan=routed_plan, usage=decision.usage)
