from hashlib import sha256

from tests.test_knowledge_base_drafts import (
    HANDBOOK_MARKDOWN,
    UPLOADED_ID,
    _client,
    _create_published_knowledge_base,
    _upload,
    _wait_for_draft,
)

IMAGE_BYTES = b"\x89PNG\r\n\x1a\n fake image"


def test_a_published_knowledge_base_lists_its_originals_and_serves_their_metadata(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)

        files = client.get(f"/knowledge-bases/{UPLOADED_ID}/files")
        assert files.status_code == 200, files.text
        entries_by_path = {entry["path"]: entry for entry in files.json()}
        assert entries_by_path["index.md"]["kind"] == "index"
        assert entries_by_path["log.md"]["kind"] == "log"
        assert entries_by_path["handbook.md"]["kind"] == "asset"
        assert entries_by_path["handbook.md"]["format"] == "markdown"
        assert not [path for path in entries_by_path if path.endswith(".md.md")]
        assert not [path for path in entries_by_path if path.startswith(".parsed")]

        asset = client.get(f"/knowledge-bases/{UPLOADED_ID}/files/handbook.md")
        assert asset.status_code == 200, asset.text
        assert asset.json()["path"] == "handbook.md"
        assert 'resource: "handbook.md"' in asset.json()["content"]
        assert asset.json()["preview"].startswith("# Team handbook")

        original = client.get(f"/knowledge-bases/{UPLOADED_ID}/files/handbook.md/original")
        assert original.status_code == 200
        assert sha256(original.content).digest() == sha256(HANDBOOK_MARKDOWN.encode()).digest()
        assert "attachment" in original.headers["content-disposition"]


def test_an_image_has_no_preview_and_downloads_from_the_draft(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        _upload(client, UPLOADED_ID, [("whiteboard.png", IMAGE_BYTES)])
        assert _wait_for_draft(client, UPLOADED_ID)["status"] == "ready"

        image = client.get(f"/knowledge-bases/{UPLOADED_ID}/draft/files/whiteboard.png").json()
        assert image["preview"] is None
        assert 'resource: "whiteboard.png"' in image["content"]
        original = client.get(f"/knowledge-bases/{UPLOADED_ID}/draft/files/whiteboard.png/original")
        assert original.status_code == 200
        assert original.content == IMAGE_BYTES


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
        parse_cache = f"/knowledge-bases/{UPLOADED_ID}/files/.parsed/handbook.md.md"
        assert client.get(parse_cache).status_code == 404
        assert client.get(f"{parse_cache}/original").status_code == 404
        not_an_asset = f"/knowledge-bases/{UPLOADED_ID}/files/index.md/original"
        assert client.get(not_an_asset).status_code == 404
        escape = f"/knowledge-bases/{UPLOADED_ID}/files/..%2F..%2Fupload.json/original"
        assert client.get(escape).status_code == 404
