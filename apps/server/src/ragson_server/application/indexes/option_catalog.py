from ragson_sdk.embeddings.errors import EmbeddingDimensionsUnsupportedError
from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.vector_stores.quantization import QUANTIZATION_SUPPORT
from ragson_sdk.vector_stores.schemas import VectorStoreName
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from ragson_server.application.indexes.schemas import (
    DocumentParserInfo,
    EmbeddingDimensionChoices,
    IndexOptionCatalog,
    StoreVectorFormats,
    VectorFormatChoice,
)
from ragson_server.infrastructure.catalogs.document_parser_catalog import DOCUMENT_PARSER_CATALOG
from ragson_server.infrastructure.catalogs.embedding_dimensions import (
    EMBEDDING_DIMENSIONS_CATALOG,
    embedding_dimensions_spec,
)
from ragson_server.infrastructure.catalogs.schemas import DocumentParserSpec, InfrastructureType

QUANTIZED_FORMATS = (VectorQuantization.INT8, VectorQuantization.BINARY)
VECTOR_FORMAT_NOTES: dict[tuple[VectorStoreName, VectorQuantization], str] = {
    (
        VectorStoreName.OPENSEARCH,
        VectorQuantization.INT8,
    ): "OpenSearch keeps 7 bits of each number and uses its Lucene engine.",
}
UNSUPPORTED_FORMAT_NOTES = {
    VectorStoreName.CHROMA: "Chroma stores float32 vectors only.",
    VectorStoreName.PINECONE: "Pinecone chooses its own vector format and does not show it.",
    VectorStoreName.S3_VECTORS: "S3 Vectors stores float32 vectors only.",
    VectorStoreName.PGVECTOR: "pgvector has no int8 vector type.",
}


def ensure_embedding_dimensions_supported(model: str, dimensions: int | None) -> None:
    if dimensions is None:
        return
    spec = embedding_dimensions_spec(model)
    supported_sizes = spec.sizes if spec is not None else ()
    if dimensions not in supported_sizes:
        raise EmbeddingDimensionsUnsupportedError(
            model_name=model, dimensions=dimensions, supported_sizes=supported_sizes
        )


def _vector_format_choice(
    store: VectorStoreName, quantization: VectorQuantization
) -> VectorFormatChoice:
    rescore = QUANTIZATION_SUPPORT[store].get(quantization)
    note = (
        VECTOR_FORMAT_NOTES.get((store, quantization))
        if rescore is not None
        else UNSUPPORTED_FORMAT_NOTES.get(store)
    )
    return VectorFormatChoice(quantization=quantization, rescore=rescore, note=note)


async def _parser_info(
    spec: DocumentParserSpec, parsers: DocumentParserResolver
) -> DocumentParserInfo:
    return DocumentParserInfo(
        parser=spec.parser,
        label=spec.label,
        description=spec.description,
        formats=tuple(sorted(spec.formats)),
        models=spec.models,
        is_paid=spec.is_paid,
        unavailable_reason=await parsers.unavailable_reason(spec.parser),
    )


async def index_option_catalog(parsers: DocumentParserResolver) -> IndexOptionCatalog:
    return IndexOptionCatalog(
        embedding_dimensions=tuple(
            EmbeddingDimensionChoices(
                models=spec.model_names,
                full_size=spec.full_size,
                sizes=spec.sizes,
                documentation_url=spec.documentation_url,
            )
            for spec in EMBEDDING_DIMENSIONS_CATALOG
        ),
        vector_formats=tuple(
            StoreVectorFormats(
                store_type=InfrastructureType(store),
                formats=tuple(
                    _vector_format_choice(store, quantization) for quantization in QUANTIZED_FORMATS
                ),
            )
            for store in VectorStoreName
        ),
        parsers=tuple(
            [await _parser_info(spec, parsers) for spec in DOCUMENT_PARSER_CATALOG.values()]
        ),
    )
