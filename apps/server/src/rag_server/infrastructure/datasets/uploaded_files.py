import csv
import io
from collections.abc import Mapping
from pathlib import Path

from pydantic import ValidationError

from rag_server.infrastructure.app_database.schemas import MAXIMUM_DATASET_NAME_LENGTH
from rag_server.infrastructure.datasets.errors import DatasetFileFormatError
from rag_server.infrastructure.datasets.schemas import DatasetFile, DatasetFileCase

CSV_SUFFIX = ".csv"
JSON_SUFFIX = ".json"
TEXT_ENCODING = "utf-8-sig"
DIALECT_SAMPLE_CHARACTERS = 4096
CSV_DELIMITERS = ",;\t"
SOURCE_PATH_SEPARATOR = "|"
FIRST_DATA_ROW = 2
CASES_FIELD = "cases"
REQUIRED_COLUMNS = ("question", "expected_answer")
UNSUPPORTED_FILE_REASON = "Upload a .csv or .json file."
NOT_UTF8_REASON = "The file is not UTF-8 text."
NO_CASES_REASON = "The file has no cases."
DEFAULT_DATASET_NAME = "Imported dataset"


def _first_issue(error: ValidationError) -> str:
    issue = error.errors()[0]
    field_path = ".".join(str(part) for part in issue["loc"])
    return f"{field_path}: {issue['msg']}" if field_path else issue["msg"]


def _json_row(error: ValidationError) -> int | None:
    match error.errors()[0]["loc"]:
        case (field_name, int() as case_index, *_) if field_name == CASES_FIELD:
            return case_index + 1
        case _:
            return None


def _decoded(content: bytes) -> str:
    try:
        return content.decode(TEXT_ENCODING)
    except UnicodeDecodeError as error:
        raise DatasetFileFormatError(NOT_UTF8_REASON) from error


def _parsed_json(text: str, name: str | None) -> DatasetFile:
    try:
        dataset_file = DatasetFile.model_validate_json(text)
        if name is None:
            return dataset_file
        return DatasetFile.model_validate({**dataset_file.model_dump(), "name": name})
    except ValidationError as error:
        raise DatasetFileFormatError(_first_issue(error), row=_json_row(error)) from error


def _csv_dialect(text: str) -> type[csv.Dialect]:
    try:
        return csv.Sniffer().sniff(text[:DIALECT_SAMPLE_CHARACTERS], delimiters=CSV_DELIMITERS)
    except csv.Error:
        return csv.excel


def _normalised_row(row: Mapping[str | None, str | list[str] | None]) -> dict[str, str]:
    return {
        column.strip().lower(): cell.strip()
        for column, cell in row.items()
        if isinstance(column, str) and isinstance(cell, str)
    }


def _source_paths(cell: str) -> tuple[str, ...]:
    return tuple(path.strip() for path in cell.split(SOURCE_PATH_SEPARATOR) if path.strip())


def _csv_case(cells: Mapping[str, str], row_number: int) -> DatasetFileCase:
    try:
        return DatasetFileCase(
            case_id=cells.get("case_id") or None,
            question=cells.get("question", ""),
            expected_answer=cells.get("expected_answer", ""),
            category=cells.get("category") or None,
            expected_source_paths=_source_paths(cells.get("expected_source_paths", "")),
        )
    except ValidationError as error:
        raise DatasetFileFormatError(_first_issue(error), row=row_number) from error


def _csv_cases(text: str) -> tuple[DatasetFileCase, ...]:
    reader = csv.DictReader(io.StringIO(text, newline=""), dialect=_csv_dialect(text))
    columns = {column.strip().lower() for column in reader.fieldnames or ()}
    missing_column = next((column for column in REQUIRED_COLUMNS if column not in columns), None)
    if missing_column is not None:
        raise DatasetFileFormatError(f"Missing column: {missing_column}")
    cases: list[DatasetFileCase] = []
    for row_number, row in enumerate(reader, start=FIRST_DATA_ROW):
        cells = _normalised_row(row)
        is_blank_row = not any(cells.values())
        if not is_blank_row:
            cases.append(_csv_case(cells, row_number))
    return tuple(cases)


def _parsed_csv(text: str, file_name: str, name: str | None) -> DatasetFile:
    cases = _csv_cases(text)
    if not cases:
        raise DatasetFileFormatError(NO_CASES_REASON)
    dataset_name = (
        name or Path(file_name).stem[:MAXIMUM_DATASET_NAME_LENGTH] or DEFAULT_DATASET_NAME
    )
    try:
        return DatasetFile(name=dataset_name, cases=cases)
    except ValidationError as error:
        raise DatasetFileFormatError(_first_issue(error)) from error


def parse_uploaded_dataset(file_name: str, content: bytes, *, name: str | None) -> DatasetFile:
    suffix = Path(file_name).suffix.lower()
    if suffix not in (CSV_SUFFIX, JSON_SUFFIX):
        raise DatasetFileFormatError(UNSUPPORTED_FILE_REASON)
    text = _decoded(content)
    if suffix == JSON_SUFFIX:
        return _parsed_json(text, name)
    return _parsed_csv(text, file_name, name)
