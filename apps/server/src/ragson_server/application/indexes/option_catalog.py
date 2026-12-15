from ragson_sdk.embeddings.errors import EmbeddingDimensionsUnsupportedError
from ragson_server.application.indexes.schemas import EmbeddingDimensionChoices, IndexOptionCatalog
from ragson_server.infrastructure.catalogs.embedding_dimensions import (
    EMBEDDING_DIMENSIONS_CATALOG,
    embedding_dimensions_spec,
)


def ensure_embedding_dimensions_supported(model: str, dimensions: int | None) -> None:
    if dimensions is None:
        return
    spec = embedding_dimensions_spec(model)
    supported_sizes = spec.sizes if spec is not None else ()
    if dimensions not in supported_sizes:
        raise EmbeddingDimensionsUnsupportedError(
            model_name=model, dimensions=dimensions, supported_sizes=supported_sizes
        )


def index_option_catalog() -> IndexOptionCatalog:
    return IndexOptionCatalog(
        embedding_dimensions=tuple(
            EmbeddingDimensionChoices(
                models=spec.model_names,
                full_size=spec.full_size,
                sizes=spec.sizes,
                documentation_url=spec.documentation_url,
            )
            for spec in EMBEDDING_DIMENSIONS_CATALOG
        )
    )
