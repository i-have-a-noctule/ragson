import asyncio

from ragson_sdk.core.errors import RagSdkError


class IngestionError(RagSdkError):
    pass


class EmbeddingModelMismatchError(IngestionError):
    def __init__(self, *, collection: str, stored_model: str, current_model: str) -> None:
        self.collection = collection
        self.stored_model = stored_model
        self.current_model = current_model
        super().__init__(
            f"embedding model changed for '{collection}' ({stored_model} -> {current_model}); "
            "reingest with rebuild=true"
        )


class EmbeddingDimensionsChangedError(IngestionError):
    def __init__(
        self, *, collection: str, stored_dimensions: int, embedded_dimensions: int
    ) -> None:
        self.collection = collection
        self.stored_dimensions = stored_dimensions
        self.embedded_dimensions = embedded_dimensions
        super().__init__(
            f"embedding dimensions changed for '{collection}' "
            f"({stored_dimensions} -> {embedded_dimensions}); reingest with rebuild=true"
        )


class ChunkContextModelMissingError(IngestionError):
    def __init__(self) -> None:
        super().__init__(
            "contextual chunks need a model to write the contexts; choose one for the "
            "Chunk context LLM or the LLM role in Models"
        )


class DocumentParserMissingError(IngestionError):
    def __init__(self, *, parser: str) -> None:
        self.parser = parser
        super().__init__(f"this ingestion can not read documents with the {parser} parser")


class IngestionInterruptedError(IngestionError):
    def __init__(self, *, collection: str) -> None:
        self.collection = collection
        super().__init__(f"ingestion of '{collection}' stopped before it finished")


def raise_if_stop_requested(stop_requested: asyncio.Event | None, *, collection: str) -> None:
    if stop_requested is not None and stop_requested.is_set():
        raise IngestionInterruptedError(collection=collection)
