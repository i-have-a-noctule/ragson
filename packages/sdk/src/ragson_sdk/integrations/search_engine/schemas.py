from ragson_sdk.core.schemas import FrozenModel, JsonObject


class SearchDocument(FrozenModel):
    document_id: str
    source: JsonObject


class SearchHit(FrozenModel):
    score: float
    source: JsonObject
