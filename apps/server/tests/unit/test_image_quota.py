"""How many questions of a generated test set come from images.

Catches:
- a knowledge base with images whose test set asks about none of them
- more image questions than images, so the same image is asked about twice
- an image question that takes the place of a question the knowledge base can not answer
- a knowledge base without images that loses questions to an empty image quota
"""

import pytest

from ragson_server.agents.testset_generation.quotas import normalised_quotas
from ragson_server.agents.testset_generation.schemas import KnowledgeBaseProfile
from ragson_server.infrastructure.app_database.schemas import QueryType, QueryTypeQuota, TestPlan

QUERY_TYPES = frozenset({QueryType.SINGLE_HOP_FACT, QueryType.IMAGE, QueryType.UNANSWERABLE})
PLAN = TestPlan(
    summary="",
    quotas=(
        QueryTypeQuota(query_type=QueryType.SINGLE_HOP_FACT, count=5),
        QueryTypeQuota(query_type=QueryType.IMAGE, count=40),
    ),
)


def profile(image_count: int) -> KnowledgeBaseProfile:
    return KnowledgeBaseProfile(
        knowledge_base_id="reports",
        concept_count=100,
        folders=(),
        concept_types={},
        statuses={},
        trust_tiers={},
        stale_concepts=0,
        link_count=0,
        trust_trap_candidates=0,
        largest_folder_size=1,
        top_tags=(),
        image_count=image_count,
    )


@pytest.mark.parametrize(
    ("case_count", "image_count", "expected"),
    [
        (10, 50, {"single_hop_fact": 8, "image": 1, "unanswerable": 1}),
        (30, 50, {"single_hop_fact": 25, "image": 2, "unanswerable": 3}),
        (80, 50, {"single_hop_fact": 68, "image": 4, "unanswerable": 8}),
        (80, 1, {"single_hop_fact": 71, "image": 1, "unanswerable": 8}),
        (80, 0, {"single_hop_fact": 72, "unanswerable": 8}),
        (1, 50, {"unanswerable": 1}),
    ],
)
def test_images_give_a_small_share_of_the_questions(
    case_count: int, image_count: int, expected: dict[str, int]
):
    quotas = normalised_quotas(PLAN, profile(image_count), case_count, QUERY_TYPES)

    assert {quota.query_type.value: quota.count for quota in quotas} == expected
