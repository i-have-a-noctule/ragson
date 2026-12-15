import asyncio

from ragson_sdk.core.errors import RagSdkError


class EntityGraphError(RagSdkError):
    pass


class EntityGraphStoppedError(EntityGraphError):
    def __init__(self) -> None:
        super().__init__("the entity graph build stopped before it finished")


class EntityGraphEmptyError(EntityGraphError):
    def __init__(self, *, index_id: str) -> None:
        self.index_id = index_id
        super().__init__(
            f"no chunk of the index '{index_id}' holds a fact, so there is no graph to build"
        )


class EntityGraphMissingError(EntityGraphError):
    def __init__(self, *, knowledge_base_id: str, index_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.index_id = index_id
        super().__init__(
            f"the index '{index_id}' of {knowledge_base_id} has no entity graph; add one on the "
            "Indexes tab of the knowledge base"
        )


def raise_if_stop_requested(stop_requested: asyncio.Event | None) -> None:
    if stop_requested is not None and stop_requested.is_set():
        raise EntityGraphStoppedError
