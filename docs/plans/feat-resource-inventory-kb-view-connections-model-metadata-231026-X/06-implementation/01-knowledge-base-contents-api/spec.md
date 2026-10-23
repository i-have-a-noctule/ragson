# Knowledge Base Contents API Implementation

## Overview

Two read-only endpoints that expose a **published** knowledge base's OKF bundle (file tree + one file's markdown), so the UI can offer a "View" drawer. The draft endpoints cannot be reused: `publish_draft` calls `self._registry.forget(...)` (`application/knowledge_base_drafts/service.py:248`), so `/draft` and `/draft/files/...` return 404 after publish and after a restart.

## Files to Modify/Create

- `apps/server/src/rag_server/application/knowledge_bases/contents.py` (new) — `knowledge_base_tree(knowledge_base_id, settings) -> list[DraftTreeEntry]` and `read_knowledge_base_file(knowledge_base_id, file_path, settings) -> DraftFileContent`.
- `apps/server/src/rag_server/application/knowledge_bases/errors.py` — add `UnknownKnowledgeBaseFileError(knowledge_base_id, file_path)`.
- `apps/server/src/rag_server/api/knowledge_bases/router.py` — add `GET /{knowledge_base_id}/files` and `GET /{knowledge_base_id}/files/{file_path:path}`. Register both **before** any catch-all route that could shadow them (there is none today; keep them next to `/{knowledge_base_id}/status`).
- `apps/server/src/rag_server/api/knowledge_bases/dependencies.py` — map `UnknownKnowledgeBaseFileError` to 404 (add it to a `CONTENTS_NOT_FOUND_ERRORS` tuple with `UnknownKnowledgeBaseError`, mirroring `DRAFT_NOT_FOUND_ERRORS` at :70).
- `apps/web-frontend-ui/openapi.json`, `apps/web-frontend-ui/src/shared/api/schema.gen.ts` — regenerate with `pnpm --filter web-frontend-ui generate:api`.

## Implementation Guidelines

Reuse, don't re-implement:
- Tree: `imported_bundle_tree(knowledge_base_id, bundle_root)` in `application/knowledge_base_drafts/bundle_import.py:157` already builds `DraftTreeEntry` (concept / index / log) from any OKF root. `bundle_import.py` imports nothing from `application/knowledge_bases`, so importing it from `knowledge_bases/contents.py` is cycle-free (`knowledge_bases/service.py:19` already imports `knowledge_base_drafts.storage`).
- Existence check: `ensure_knowledge_base_exists(knowledge_base_id, settings)` (`knowledge_bases/service.py:49`).
- Path guard + `.md` only: copy the logic of `read_draft_file` (`knowledge_base_drafts/service.py:219-233`) against the published root `settings.knowledge_bases_directory / knowledge_base_id`.
- Keep the wire DTOs `DraftTreeEntry` and `DraftFileContent` (no rename; avoids churning every draft consumer).

Orientative:

```python
# application/knowledge_bases/contents.py
def knowledge_base_tree(knowledge_base_id: str, settings: Settings) -> list[DraftTreeEntry]:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    return imported_bundle_tree(knowledge_base_id, _bundle_root(knowledge_base_id, settings))


def read_knowledge_base_file(
    knowledge_base_id: str, file_path: str, settings: Settings
) -> DraftFileContent:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    bundle_root = _bundle_root(knowledge_base_id, settings).resolve()
    candidate = (bundle_root / file_path).resolve()
    if not (candidate.is_relative_to(bundle_root) and candidate.suffix == PREVIEWABLE_SUFFIX and candidate.is_file()):
        raise UnknownKnowledgeBaseFileError(knowledge_base_id=knowledge_base_id, file_path=file_path)
    return DraftFileContent(path=candidate.relative_to(bundle_root).as_posix(), content=candidate.read_text(encoding=TEXT_ENCODING))
```

```python
# api/knowledge_bases/router.py
@router.get("/{knowledge_base_id}/files", response_model=list[DraftTreeEntry])
def list_knowledge_base_files(knowledge_base_id: str, settings: Settings = Depends(get_settings)) -> list[DraftTreeEntry]:
    with knowledge_base_contents_errors_to_http():
        return knowledge_base_tree(knowledge_base_id, settings)

@router.get("/{knowledge_base_id}/files/{file_path:path}", response_model=DraftFileContent)
def get_knowledge_base_file(...) -> DraftFileContent: ...
```

- Import `PREVIEWABLE_SUFFIX` / `TEXT_ENCODING` from wherever `knowledge_base_drafts/service.py` gets them; do not redeclare.
- Log nothing on reads (matches existing GET handlers).
- No admin-token guard: the other KB GETs have none.

## Dependencies

None new.

## Integration Notes

- Wire contract consumed by module 02: `GET /knowledge-bases/{id}/files -> DraftTreeEntry[]` (path, kind, title, concept_type, characters) and `GET /knowledge-bases/{id}/files/{path} -> DraftFileContent` (path, content). 404 for unknown KB or file.
- The drawer's stats come from the **existing** `GET /knowledge-bases/{id}/status` (`KnowledgeBaseStatus.last_report: IngestionReport`), already in `schema.gen.ts` but unaliased in the frontend.
