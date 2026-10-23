# Dataset Import (CSV/JSON) + Single Knowledge Base, Server Side

## Overview

A multipart import endpoint that accepts `.csv` or `.json`, parses it with the stdlib, and creates a dataset assigned to exactly the knowledge base chosen in the form. The server model keeps `knowledge_base_ids` as a list; single-KB is a UI rule.

## Files to Modify/Create

- `apps/server/src/rag_server/infrastructure/datasets/uploaded_files.py` (new): `parse_uploaded_dataset(file_name: str, content: bytes, *, name: str) -> DatasetFile`.
- `apps/server/src/rag_server/infrastructure/datasets/errors.py` (new or existing): `DatasetFileFormatError(reason: str, row: int | None)`, rooted in the datasets error hierarchy used by `api/datasets/dependencies.py`.
- `apps/server/src/rag_server/application/datasets/service.py`: `import_uploaded(file_name, content, knowledge_base_id, name) -> DatasetMutationOutcome`. It parses, sets `knowledge_base_ids=(knowledge_base_id,)` (overriding any ids in a JSON file), then reuses `import_dataset`.
- `apps/server/src/rag_server/api/datasets/router.py`: `POST /import-file`.
- `apps/server/src/rag_server/api/datasets/dependencies.py`: map `DatasetFileFormatError` → 422 (detail includes the row) and too-large → 413.
- `apps/server/tests/test_dataset_import_files.py` (new).

## Implementation Guidelines

```python
@router.post("/import-file", response_model=DatasetMutationOutcome)
async def import_dataset_file(
    file: UploadFile,
    knowledge_base_id: Annotated[str, Form()],
    name: Annotated[str | None, Form()] = None,
    service: DatasetService = Depends(get_dataset_service),
    settings: Settings = Depends(get_settings),
) -> DatasetMutationOutcome:
    content = await file.read(settings.dataset_upload_max_bytes + 1)
    if len(content) > settings.dataset_upload_max_bytes:
        raise HTTPException(status_code=413, detail=f"Dataset files are limited to {settings.dataset_upload_max_bytes // 1_000_000} MB.")
    with dataset_errors_to_http():
        return service.import_uploaded(file.filename or "dataset", content, knowledge_base_id, name)
```

`parse_uploaded_dataset`:

- **Choosing the parser:** pick by suffix (`.csv`, `.json`, case-insensitive). Anything else raises `DatasetFileFormatError("Upload a .csv or .json file.")`.
- **Decoding:** `content.decode("utf-8-sig")`. A `UnicodeDecodeError` raises a format error: "The file is not UTF-8 text."
- **JSON:**
  - `DatasetFile.model_validate_json(text)`.
  - When `name` is given, it overrides the file's name.
  - A `ValidationError` is turned into a format error that carries the first error's `loc`, e.g. `cases.3.question`, so the row is `3 + 1`.
- **CSV:**
  - Sniff the dialect: `sample = text[:4096]`, then `csv.Sniffer().sniff(sample, delimiters=",;\t")`. On `csv.Error`, fall back to `csv.excel`.
  - `reader = csv.DictReader(io.StringIO(text, newline=""), dialect=dialect)`.
  - Header keys are normalised with `.strip().lower()`.
  - `question` and `expected_answer` are required headers. If either is missing: "Missing column: expected_answer".
  - Per row (`row_number` starts at 2): skip it when every value is blank.
  - `expected_source_paths = tuple(p.strip() for p in (row.get("expected_source_paths") or "").split("|") if p.strip())`.
  - Build `DatasetFileCase(case_id=row.get("case_id") or None, question=..., expected_answer=..., category=row.get("category") or None, expected_source_paths=...)`. A `ValidationError` becomes a format error with `row=row_number`.
  - No rows gives "The file has no cases."
  - The dataset name defaults to `Path(file_name).stem`, capped at 120 characters.
- `DatasetFile` validators (unique `case_id`, max 1000 cases) apply unchanged.

## Dependencies

- Stdlib `csv`, `io`, `pathlib`.
- `python-multipart` (already a server dependency).

## Integration Notes

- The frontend (module 08) posts `FormData(file, knowledge_base_id, name?)` through an `openapi-fetch` `bodySerializer`, the same pattern as `useStartDraft`. Per the project-architecture rule, the single documented `File` cast goes in the mutation.
- `POST /datasets/import` (JSON body) stays for scripts and tests.
- **Tests:**
  - comma CSV;
  - semicolon CSV with a BOM;
  - tab CSV;
  - a quoted field with a newline and comma;
  - `|` paths with spaces;
  - a missing column (422, message names the column);
  - a bad row (422 with `row`);
  - JSON whose `knowledge_base_ids=["x","y"]` is replaced by the form KB;
  - over the size limit (413);
  - an unknown KB (404);
  - a `.txt` file (422).
