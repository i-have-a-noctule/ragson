import math
from collections.abc import Mapping

from ragson_server.agents.testset_generation.schemas import KnowledgeBaseProfile
from ragson_server.infrastructure.app_database.schemas import QueryType, QueryTypeQuota, TestPlan

MINIMUM_UNANSWERABLE_FRACTION = 0.1
IMAGE_CASE_FRACTION = 0.05
MINIMUM_CONCEPTS_FOR_COMPARISON = 2
QUERY_TYPE_ORDER = tuple(QueryType)
# The planner does not weigh these types: the rules here give their counts.
FIXED_SHARE_TYPES = frozenset({QueryType.UNANSWERABLE, QueryType.IMAGE})


def supported_query_types(profile: KnowledgeBaseProfile) -> frozenset[QueryType]:
    unsupported: set[QueryType] = set()
    if profile.link_count == 0:
        unsupported.add(QueryType.MULTI_HOP)
    if profile.trust_trap_candidates == 0:
        unsupported.add(QueryType.TRUST_TRAP)
    if profile.largest_folder_size < MINIMUM_CONCEPTS_FOR_COMPARISON:
        unsupported.add(QueryType.COMPARATIVE)
    if profile.image_count == 0:
        unsupported.add(QueryType.IMAGE)
    return frozenset(QueryType) - unsupported


def image_case_count(case_count: int, *, image_count: int) -> int:
    """The image cases of a test set, each from its own image; the unanswerable cases go first."""
    answerable_count = case_count - _minimum_unanswerable_count(case_count)
    return min(math.ceil(IMAGE_CASE_FRACTION * case_count), image_count, answerable_count)


def _minimum_unanswerable_count(case_count: int) -> int:
    return math.ceil(MINIMUM_UNANSWERABLE_FRACTION * case_count)


def _largest_remainder_split(weights: Mapping[QueryType, int], total: int) -> dict[QueryType, int]:
    weight_sum = sum(weights.values())
    exact_shares = {
        query_type: total * weight / weight_sum for query_type, weight in weights.items()
    }
    counts = {query_type: math.floor(share) for query_type, share in exact_shares.items()}
    remaining = total - sum(counts.values())
    by_remainder = sorted(
        weights,
        key=lambda query_type: (
            -(exact_shares[query_type] - counts[query_type]),
            QUERY_TYPE_ORDER.index(query_type),
        ),
    )
    for query_type in by_remainder[:remaining]:
        counts[query_type] += 1
    return counts


def _planned_quotas(
    plan: TestPlan, supported: frozenset[QueryType]
) -> dict[QueryType, QueryTypeQuota]:
    planned: dict[QueryType, QueryTypeQuota] = {}
    for quota in plan.quotas:
        if quota.query_type in supported and quota.query_type not in planned:
            planned[quota.query_type] = quota
    return planned


def normalised_quotas(
    plan: TestPlan,
    profile: KnowledgeBaseProfile,
    case_count: int,
    allowed_query_types: frozenset[QueryType],
) -> tuple[QueryTypeQuota, ...]:
    supported = supported_query_types(profile) & allowed_query_types
    planned = _planned_quotas(plan, supported)
    minimum_unanswerable = _minimum_unanswerable_count(case_count)
    planned_unanswerable = planned.get(QueryType.UNANSWERABLE)
    unanswerable_count = min(
        case_count,
        max(planned_unanswerable.count if planned_unanswerable else 0, minimum_unanswerable),
    )
    answerable_types = [
        query_type
        for query_type in QUERY_TYPE_ORDER
        if query_type in supported and query_type not in FIXED_SHARE_TYPES
    ]
    planned_weights = {
        query_type: planned[query_type].count
        for query_type in answerable_types
        if query_type in planned and planned[query_type].count > 0
    }
    weights = planned_weights or dict.fromkeys(answerable_types, 1)
    image_question_count = (
        min(
            image_case_count(case_count, image_count=profile.image_count),
            case_count - unanswerable_count,
        )
        if QueryType.IMAGE in supported
        else 0
    )
    counts = {
        **_largest_remainder_split(weights, case_count - unanswerable_count - image_question_count),
        QueryType.IMAGE: image_question_count,
        QueryType.UNANSWERABLE: unanswerable_count,
    }
    return tuple(
        QueryTypeQuota(
            query_type=query_type,
            count=counts[query_type],
            rationale=planned[query_type].rationale if query_type in planned else "",
            focus_concept_paths=(
                planned[query_type].focus_concept_paths if query_type in planned else ()
            ),
        )
        for query_type in QUERY_TYPE_ORDER
        if counts.get(query_type, 0) > 0
    )
