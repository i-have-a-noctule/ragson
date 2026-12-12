import json

from fastapi.testclient import TestClient

from ragson_server.composition import get_settings
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, write_demo_bundle
from tests.test_api_e2e import make_client

UTF8_BOM = "﻿"


def import_client(tmp_path, **settings_overrides: object) -> TestClient:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    if settings_overrides:
        overridden = harness.settings.model_copy(update=settings_overrides)
        client.app.dependency_overrides[get_settings] = lambda: overridden  # pyright: ignore[reportAttributeAccessIssue]
    return client


def upload(
    client: TestClient,
    file_name: str,
    content: str | bytes,
    *,
    knowledge_base_id: str = DEMO_KNOWLEDGE_BASE_ID,
    name: str | None = None,
):
    payload = content.encode() if isinstance(content, str) else content
    form = {"knowledge_base_id": knowledge_base_id, **({"name": name} if name else {})}
    return client.post("/testsets/import-file", data=form, files={"file": (file_name, payload)})


def test_comma_csv_becomes_a_testset_named_after_the_file(tmp_path):
    client = import_client(tmp_path)
    csv_text = (
        "question,expected_answer,category,expected_source_paths\n"
        'What is BM25?,"A ranking function, lexical",lexical,'
        " concepts/bm25.md | concepts/hybrid.md\n"
        "\n"
        "What does reranking do?,Reorders candidates,,\n"
    )
    with client:
        response = upload(client, "Retrieval basics.csv", csv_text)
    assert response.status_code == 201, response.text
    testset = response.json()
    assert testset["name"] == "Retrieval basics"
    assert testset["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
    assert [case["question"] for case in testset["cases"]] == [
        "What is BM25?",
        "What does reranking do?",
    ]
    first, second = testset["cases"]
    assert first["expected_answer"] == "A ranking function, lexical"
    assert first["expected_source_paths"] == ["concepts/bm25.md", "concepts/hybrid.md"]
    assert second["category"] is None


def test_semicolon_csv_with_a_bom_and_windows_line_endings(tmp_path):
    client = import_client(tmp_path)
    csv_text = (
        f"{UTF8_BOM}Question;Expected_Answer;Case_ID\r\n"
        '"Two\r\nlines?";"Yes; with a semicolon";first\r\n'
        "Second?;Sure;second\r\n"
    )
    with client:
        response = upload(client, "export.csv", csv_text.encode("utf-8"), name="Excel export")
    assert response.status_code == 201, response.text
    testset = response.json()
    assert testset["name"] == "Excel export"
    assert [case["case_id"] for case in testset["cases"]] == ["first", "second"]
    assert testset["cases"][0]["question"] == "Two\r\nlines?"
    assert testset["cases"][0]["expected_answer"] == "Yes; with a semicolon"


def test_tab_separated_csv(tmp_path):
    client = import_client(tmp_path)
    with client:
        response = upload(client, "tabs.csv", "question\texpected_answer\nWhy?\tBecause.\n")
    assert response.status_code == 201, response.text
    assert response.json()["cases"][0]["expected_answer"] == "Because."


def test_csv_errors_name_the_column_or_the_row(tmp_path):
    client = import_client(tmp_path)
    with client:
        missing_column = upload(client, "bad.csv", "question,answer\nWhy?,Because.\n")
        bad_row = upload(
            client, "bad.csv", f"question,expected_answer,category\nWhy?,Because,{'x' * 81}\n"
        )
        empty = upload(client, "empty.csv", "question,expected_answer\n")
        duplicate_ids = upload(
            client, "dupes.csv", "case_id,question,expected_answer\na,Q1,A1\na,Q2,A2\n"
        )
        wrong_type = upload(client, "notes.txt", "question,expected_answer\n")
        not_utf8 = upload(client, "latin.csv", "question,expected_answer\nañ,b\n".encode("latin-1"))
    assert missing_column.status_code == 422
    assert "Missing column: expected_answer" in missing_column.json()["detail"]
    assert bad_row.status_code == 422
    assert bad_row.json()["detail"].startswith("Row 2:")
    assert empty.status_code == 422
    assert "no cases" in empty.json()["detail"]
    assert duplicate_ids.status_code == 422
    assert wrong_type.status_code == 422
    assert "Upload a .csv or .json file." in wrong_type.json()["detail"]
    assert not_utf8.status_code == 422
    assert "not UTF-8" in not_utf8.json()["detail"]


def test_json_upload_is_assigned_to_the_chosen_knowledge_base(tmp_path):
    client = import_client(tmp_path)
    testset_file = {
        "name": "From JSON",
        "knowledge_base_ids": ["x", "y"],
        "cases": [{"question": "Why?", "expected_answer": "Because."}],
    }
    bad_file = {"name": "Broken", "cases": [{"question": "Q"}, {"expected_answer": "A"}]}
    with client:
        response = upload(client, "testset.json", json.dumps(testset_file))
        broken = upload(client, "broken.json", json.dumps(bad_file))
        long_name = upload(client, "testset.json", json.dumps(testset_file), name="n" * 200)
    assert response.status_code == 201, response.text
    assert response.json()["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
    assert response.json()["source"] == "user"
    assert broken.status_code == 422
    assert broken.json()["detail"].startswith("Row 1: cases.0.expected_answer")
    assert long_name.status_code == 422


def test_oversized_files_and_unknown_knowledge_bases_are_rejected(tmp_path):
    client = import_client(tmp_path, testset_upload_max_bytes=64)
    with client:
        oversized = upload(client, "big.csv", "question,expected_answer\n" + "Why?,Yes\n" * 20)
        unknown = upload(
            client, "small.csv", "question,expected_answer\nWhy?,Yes\n", knowledge_base_id="nope"
        )
    assert oversized.status_code == 413
    assert unknown.status_code == 422
