from typing import Literal

from pydantic import Field

from ragson_sdk.integrations.document_parser_http.schemas import ParserAnswer


class AnalyzedPage(ParserAnswer):
    page_number: int = Field(alias="pageNumber")


class AnalyzeResult(ParserAnswer):
    content: str = ""
    pages: tuple[AnalyzedPage, ...] = ()


class AnalyzeError(ParserAnswer):
    code: str = ""
    message: str = ""


class AnalyzeOperation(ParserAnswer):
    status: Literal["notStarted", "running", "failed", "succeeded", "canceled", "skipped"]
    result: AnalyzeResult | None = Field(default=None, alias="analyzeResult")
    error: AnalyzeError | None = None
