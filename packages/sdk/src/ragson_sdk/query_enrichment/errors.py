from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.query_enrichment.schemas import EnrichmentTechnique


class QueryEnrichmentError(RagSdkError):
    pass


class EnrichmentOutputError(QueryEnrichmentError):
    def __init__(self, *, technique: EnrichmentTechnique, reason: str) -> None:
        self.technique = technique
        self.reason = reason
        super().__init__(f"query enrichment {technique} failed: {reason}")


class EnrichmentUnavailableError(QueryEnrichmentError):
    def __init__(self, *, technique: EnrichmentTechnique, reason: str) -> None:
        self.technique = technique
        self.reason = reason
        super().__init__(f"query enrichment {technique} is unavailable: {reason}")
