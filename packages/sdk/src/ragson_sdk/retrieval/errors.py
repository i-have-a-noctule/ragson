from ragson_sdk.core.errors import RagSdkError


class RetrievalError(RagSdkError):
    pass


class EmbeddingDimensionMismatchError(RetrievalError):
    def __init__(self, *, collection: str, indexed_dimensions: int, query_dimensions: int) -> None:
        self.collection = collection
        self.indexed_dimensions = indexed_dimensions
        self.query_dimensions = query_dimensions
        super().__init__(
            f"collection '{collection}' was indexed with {indexed_dimensions}-dimensional "
            f"embeddings but the selected embedding model produces {query_dimensions}; "
            "rebuild the index with this model"
        )


class ConceptFilterUnsupportedError(RetrievalError):
    def __init__(self, *, collection: str) -> None:
        self.collection = collection
        super().__init__(
            f"collection '{collection}' was indexed before concept attributes became "
            "filterable; re-ingest the index to filter by concept"
        )


class RouteOutsideFilterError(RetrievalError):
    def __init__(self, *, root_folders: tuple[str, ...]) -> None:
        self.root_folders = root_folders
        super().__init__(
            f"the routed folders {', '.join(root_folders)} are outside the folders of the "
            "concept filter"
        )


class RetrieverWeightCountError(RetrievalError, ValueError):
    def __init__(self, *, retriever_count: int, weight_count: int) -> None:
        self.retriever_count = retriever_count
        self.weight_count = weight_count
        super().__init__(
            f"a hybrid retriever with {retriever_count} retrievers got {weight_count} weights; "
            "give one weight per retriever"
        )


class RetrieverDepthCountError(RetrievalError, ValueError):
    def __init__(self, *, retriever_count: int, depth_count: int) -> None:
        self.retriever_count = retriever_count
        self.depth_count = depth_count
        super().__init__(
            f"a hybrid retriever with {retriever_count} retrievers got {depth_count} depths; "
            "give one depth per retriever"
        )
