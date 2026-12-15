from ragson_server.infrastructure.catalogs.schemas import EmbeddingDimensionsSpec

OPENAI_EMBEDDINGS_URL = "https://platform.openai.com/docs/guides/embeddings"
VOYAGE_EMBEDDINGS_URL = "https://docs.voyageai.com/docs/embeddings"

# Cohere is left out: its documents do not say that a cut vector equals its API parameter.
# nomic-embed-text v1.5 is left out: it needs a layer norm before the cut.
EMBEDDING_DIMENSIONS_CATALOG: tuple[EmbeddingDimensionsSpec, ...] = (
    EmbeddingDimensionsSpec(
        model_names=("text-embedding-3-small",),
        full_size=1536,
        sizes=(256, 512, 1024),
        documentation_url=OPENAI_EMBEDDINGS_URL,
    ),
    EmbeddingDimensionsSpec(
        model_names=("text-embedding-3-large",),
        full_size=3072,
        sizes=(256, 512, 1024, 1536),
        documentation_url=OPENAI_EMBEDDINGS_URL,
    ),
    EmbeddingDimensionsSpec(
        model_names=("gemini-embedding-001",),
        full_size=3072,
        sizes=(768, 1536),
        documentation_url="https://ai.google.dev/gemini-api/docs/embeddings",
    ),
    EmbeddingDimensionsSpec(
        model_names=("voyage-3-large", "voyage-3.5", "voyage-3.5-lite", "voyage-code-3"),
        full_size=1024,
        sizes=(256, 512),
        documentation_url=VOYAGE_EMBEDDINGS_URL,
    ),
    EmbeddingDimensionsSpec(
        model_names=("mxbai-embed-large-v1",),
        full_size=1024,
        sizes=(64, 128, 256, 512),
        documentation_url="https://www.mixedbread.com/blog/binary-mrl",
    ),
    EmbeddingDimensionsSpec(
        model_names=("qwen3-embedding-0.6b",),
        full_size=1024,
        sizes=(128, 256, 512),
        documentation_url="https://huggingface.co/Qwen/Qwen3-Embedding-0.6B",
    ),
)
_SPECS_BY_MODEL_NAME = {
    model_name: spec for spec in EMBEDDING_DIMENSIONS_CATALOG for model_name in spec.model_names
}


def embedding_dimensions_spec(model: str) -> EmbeddingDimensionsSpec | None:
    """Finds a model under any routing prefix, for example openai/text-embedding-3-small."""
    return _SPECS_BY_MODEL_NAME.get(model.rsplit("/", 1)[-1].lower())
