from collections.abc import Mapping

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.app_database.schemas import QueryType, TestsetDepth


class DepthProfile(FrozenModel):
    case_count: int = Field(ge=1)
    query_types: frozenset[QueryType]
    personas: tuple[str, ...] = Field(min_length=1)
    styles: tuple[str, ...] = Field(min_length=1)


CORE_QUERY_TYPES = frozenset(
    {
        QueryType.SINGLE_HOP_FACT,
        QueryType.EXACT_TERM,
        QueryType.PARAPHRASE,
        QueryType.IMAGE,
        QueryType.UNANSWERABLE,
    }
)
BALANCED_QUERY_TYPES = CORE_QUERY_TYPES | {
    QueryType.MULTI_HOP,
    QueryType.COMPARATIVE,
    QueryType.ABSTRACT,
}
BALANCED_PERSONAS = ("new hire", "manager", "expert")
BALANCED_STYLES = ("search-like", "conversational")

DEPTH_PROFILES: Mapping[TestsetDepth, DepthProfile] = {
    TestsetDepth.QUICK: DepthProfile(
        case_count=10,
        query_types=CORE_QUERY_TYPES,
        personas=("everyday user",),
        styles=("search-like",),
    ),
    TestsetDepth.BALANCED: DepthProfile(
        case_count=30,
        query_types=BALANCED_QUERY_TYPES,
        personas=BALANCED_PERSONAS,
        styles=BALANCED_STYLES,
    ),
    TestsetDepth.EXTENSIVE: DepthProfile(
        case_count=80,
        query_types=frozenset(QueryType),
        personas=(*BALANCED_PERSONAS, "auditor", "customer", "non-native speaker"),
        styles=(*BALANCED_STYLES, "terse", "with a typo", "with background context"),
    ),
}
