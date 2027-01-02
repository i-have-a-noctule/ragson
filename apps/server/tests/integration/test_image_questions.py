# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
"""The questions that a generation writes from images.

Catches:
- an answer that the image does not show, kept as the expected answer of a case
- a case that does not say which page of its file holds the answer
- a model that refuses images and so loses the whole test set
- one failed call that turns off the questions about every other image
- a test set without image questions that does not say why
- a form that announces another number of image questions than the generation writes
"""

import json
from collections.abc import Callable
from io import BytesIO
from typing import Any

import pytest
from pydantic import JsonValue
from pypdfium2 import PdfBitmap, PdfDocument, PdfImage, PdfMatrix

from ragson_testkit.server import (
    PROVIDER_CONNECTION_ID,
    JsonObject,
    RunningServer,
)
from ragson_testkit.wiremock import Lane

CHAT_ROUTE = "chat/completions"
PAGE_SIDE = 200
TEXT_ONLY_MODEL = "o3-mini"
TEXT_CASE: JsonObject = {
    "query_type": "single_hop_fact",
    "question": "How long does a refund take?",
    "expected_answer": "Five days.",
    "expected_source_paths": ["refunds.md.md"],
    "evidence": [{"concept_path": "refunds.md.md", "quote": "A refund takes five days."}],
}
PLAN: JsonObject = {
    "plan": {"summary": "Refunds.", "quotas": [{"query_type": "single_hop_fact", "count": 5}]}
}


def output(arguments: JsonObject) -> JsonObject:
    """The answer of a model that gives its structured output."""
    call: JsonObject = {"name": "final_result", "arguments": json.dumps(arguments)}
    return {
        "id": "chat-1",
        "object": "chat.completion",
        "created": 1767000000,
        "model": "careful",
        "choices": [
            {
                "index": 0,
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [{"id": "call-1", "type": "function", "function": call}],
                },
            }
        ],
    }


def scan_on_page_two() -> bytes:
    document = PdfDocument.new()
    document.new_page(PAGE_SIDE, PAGE_SIDE)
    scanned_page = document.new_page(PAGE_SIDE, PAGE_SIDE)
    picture = PdfImage.new(document)
    picture.set_bitmap(PdfBitmap.new_native(4, 4, 2))
    picture.set_matrix(PdfMatrix().scale(PAGE_SIDE, PAGE_SIDE))
    scanned_page.insert_obj(picture)
    scanned_page.gen_content()
    content = BytesIO()
    document.save(content)
    return content.getvalue()


def answer_the_text_questions(lane: Lane) -> None:
    """Seven text questions are two batches, and they come before the image question."""
    lane.answer_next(CHAT_ROUTE, output(PLAN))
    lane.answer_next(CHAT_ROUTE, output({"cases": [TEXT_CASE]}))
    lane.answer_next(CHAT_ROUTE, output({"cases": []}))


def image_requests(lane: Lane) -> list[str]:
    return [request.body for request in lane.requests_to(CHAT_ROUTE) if "image_url" in request.body]


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    return start_server({"PROVIDER_MAX_ATTEMPTS": "1", "TESTSET_GENERATION_TOP_UP_ROUNDS": "0"})


@pytest.fixture
def knowledge_base(server: RunningServer, unique_name: Callable[[str], str]) -> str:
    knowledge_base_id = unique_name("scans")
    server.publish_documents(
        knowledge_base_id,
        {
            "refunds.md": "A refund takes five days.",
            "one.pdf": scan_on_page_two(),
            "two.pdf": scan_on_page_two(),
        },
    )
    return knowledge_base_id


def generated_testset(
    server: RunningServer, knowledge_base_id: str, **options: JsonValue
) -> dict[str, Any]:
    started = server.client.post(
        "/testsets/generations",
        json={"knowledge_base_id": knowledge_base_id, "depth": "quick", **options},
    )
    path = f"/testsets/generations/{started.raise_for_status().json()['generation_id']}"
    # The stream ends with the generation.
    server.client.get(f"{path}/events", timeout=30)
    generation = server.client.get(path).json()
    assert generation["error"] is None
    return server.client.get(f"/testsets/{generation['testset_id']}").json()


def test_an_answer_that_the_image_does_not_show_gives_way_to_the_next_image(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    answer_the_text_questions(lane)
    lane.answer_next(
        CHAT_ROUTE, output({"question": "What was the revenue?", "expected_answer": "9"})
    )
    lane.answer_next(CHAT_ROUTE, output({"answer_from_image": "7", "agrees": False}))
    lane.answer_next(
        CHAT_ROUTE, output({"question": "What was the cost in May?", "expected_answer": "4"})
    )
    lane.answer_next(CHAT_ROUTE, output({"answer_from_image": "4", "agrees": True}))

    testset = generated_testset(server, knowledge_base)

    [image_case] = [case for case in testset["cases"] if case["category"] == "image"]
    assert (image_case["question"], image_case["expected_answer"], image_case["source_page"]) == (
        "What was the cost in May?",
        "4",
        2,
    )
    assert image_case["expected_source_paths"][0] in {"one.pdf.md", "two.pdf.md"}
    assert len(image_requests(lane)) == 4
    assert testset["generation"]["images_skipped_reason"] is None


def test_a_model_that_refuses_an_image_still_writes_the_other_questions(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    answer_the_text_questions(lane)
    lane.answer_next(CHAT_ROUTE, {"error": {"message": "no image input"}}, status=400)
    lane.answer_next(CHAT_ROUTE, {"error": {"message": "no image input"}}, status=400)

    testset = generated_testset(server, knowledge_base)

    assert [case["category"] for case in testset["cases"]] == ["single_hop_fact"]
    assert len(image_requests(lane)) == 2
    assert testset["generation"]["images_skipped_reason"] == (
        "careful failed on the images, so Ragson left out image questions"
    )


def test_a_model_that_reads_only_text_gets_no_image(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    answer_the_text_questions(lane)

    testset = generated_testset(
        server,
        knowledge_base,
        language_model={"connection_id": PROVIDER_CONNECTION_ID, "model": TEXT_ONLY_MODEL},
    )

    assert [case["category"] for case in testset["cases"]] == ["single_hop_fact"]
    assert image_requests(lane) == []
    assert testset["generation"]["images_skipped_reason"] == (
        "o3-mini cannot read images, so this test set has no image questions"
    )


def test_the_form_knows_the_image_questions_of_each_depth(
    server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("reports")
    texts = {f"note-{number}.md": f"Note {number} is short." for number in range(28)}
    server.publish_documents(
        knowledge_base_id, {**texts, "one.pdf": scan_on_page_two(), "two.pdf": scan_on_page_two()}
    )

    path = "/testsets/generations/images"
    query = {"knowledge_base_id": knowledge_base_id}
    text_only_model = {"connection_id": PROVIDER_CONNECTION_ID, "model": TEXT_ONLY_MODEL}
    by_default = server.client.get(path, params=query).raise_for_status().json()
    text_only = server.client.get(path, params=query | text_only_model).json()

    assert by_default == {
        "image_count": 2,
        "image_cases": {"quick": 1, "balanced": 2, "extensive": 2},
        "model": "careful",
        "reads_images": None,
    }
    assert text_only["reads_images"] is False


def test_one_failed_image_does_not_stop_the_others(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    answer_the_text_questions(lane)
    lane.answer_next(CHAT_ROUTE, {"error": {"message": "overloaded"}}, status=503)
    lane.answer_next(
        CHAT_ROUTE, output({"question": "What was the cost in May?", "expected_answer": "4"})
    )
    lane.answer_next(CHAT_ROUTE, output({"answer_from_image": "4", "agrees": True}))

    testset = generated_testset(server, knowledge_base)

    assert sorted(case["category"] for case in testset["cases"]) == ["image", "single_hop_fact"]
    assert testset["generation"]["images_skipped_reason"] is None


def test_images_that_show_no_fact_are_named_in_the_result(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    answer_the_text_questions(lane)
    lane.answer_next(CHAT_ROUTE, output({"question": None, "expected_answer": None}))
    lane.answer_next(CHAT_ROUTE, output({"question": None, "expected_answer": None}))

    testset = generated_testset(server, knowledge_base)

    assert testset["generation"]["images_skipped_reason"] == (
        "0 of 1 image questions passed the check"
    )
