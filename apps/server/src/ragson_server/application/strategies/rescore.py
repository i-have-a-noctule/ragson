from collections.abc import Sequence

from ragson_sdk.strategies.schemas import RankedRetrievalParameters, StrategyParameters
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.quantization import RescoreControl
from ragson_server.application.strategies.errors import RescoreNotSelectableError
from ragson_server.application.strategies.schemas import StrategyComponents


async def ensure_rescore_selectable(
    parameters: StrategyParameters,
    components: StrategyComponents,
    knowledge_base_ids: Sequence[str],
    index_id: str,
    *,
    contender_name: str | None = None,
) -> None:
    """Refuses rescore off on a quantized index whose store always rescores."""
    turns_rescore_off = (
        isinstance(parameters, RankedRetrievalParameters) and not parameters.rescore_quantized
    )
    if not turns_rescore_off:
        return
    vector_store = components.vector_store
    for knowledge_base_id in knowledge_base_ids:
        manifest = await vector_store.read_manifest(
            collection_name_for(knowledge_base_id, components.embedding_model.model_name, index_id)
        )
        if manifest is None:
            continue
        rescore_control = vector_store.quantization_support.get(manifest.options.quantization)
        if rescore_control is RescoreControl.ALWAYS:
            raise RescoreNotSelectableError(
                store=vector_store.name, index_id=index_id, contender_name=contender_name
            )
