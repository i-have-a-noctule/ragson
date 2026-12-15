from typing import Literal

from ragson_sdk.integrations.document_parser_http.schemas import ParserAnswer


class DoclingTask(ParserAnswer):
    task_id: str
    task_status: Literal["pending", "started", "success", "partial_success", "skipped", "failure"]
    error_message: str | None = None


class DoclingDocument(ParserAnswer):
    md_content: str | None = None


class DoclingError(ParserAnswer):
    error_message: str = ""


class DoclingResult(ParserAnswer):
    document: DoclingDocument
    status: str
    errors: tuple[DoclingError, ...] = ()
