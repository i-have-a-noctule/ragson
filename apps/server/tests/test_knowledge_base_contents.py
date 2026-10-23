from tests.test_knowledge_base_drafts import UPLOADED_ID, _client, _create_published_knowledge_base


def test_a_published_knowledge_base_lists_its_bundle_and_serves_its_markdown(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)

        files = client.get(f"/knowledge-bases/{UPLOADED_ID}/files")
        assert files.status_code == 200, files.text
        entries_by_path = {entry["path"]: entry for entry in files.json()}
        assert entries_by_path["index.md"]["kind"] == "index"
        assert entries_by_path["log.md"]["kind"] == "log"
        concept_paths = [
            path for path, entry in entries_by_path.items() if entry["kind"] == "concept"
        ]
        assert concept_paths

        concept = client.get(f"/knowledge-bases/{UPLOADED_ID}/files/{concept_paths[0]}")
        assert concept.status_code == 200, concept.text
        assert concept.json()["path"] == concept_paths[0]
        assert concept.json()["content"]


def test_knowledge_base_contents_reject_unknown_bases_files_and_traversal(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)

        assert client.get("/knowledge-bases/missing/files").status_code == 404
        assert client.get("/knowledge-bases/missing/files/index.md").status_code == 404
        assert client.get(f"/knowledge-bases/{UPLOADED_ID}/files/absent.md").status_code == 404
        assert (
            client.get(f"/knowledge-bases/{UPLOADED_ID}/files/..%2F..%2Fsecret.md").status_code
            == 404
        )
        assert client.get(f"/knowledge-bases/{UPLOADED_ID}/files/index%00.md").status_code == 404
