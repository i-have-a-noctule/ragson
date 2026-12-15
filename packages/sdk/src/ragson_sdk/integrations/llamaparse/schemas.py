from ragson_sdk.integrations.document_parser_http.schemas import ParserAnswer


class UploadedFile(ParserAnswer):
    id: str


class ParseJob(ParserAnswer):
    id: str
    status: str
    error_message: str | None = None


class ParsedPage(ParserAnswer):
    page_number: int
    markdown: str = ""
    success: bool = True
    error: str | None = None


class ParsedMarkdown(ParserAnswer):
    pages: tuple[ParsedPage, ...] = ()


class ParseJobAnswer(ParserAnswer):
    job: ParseJob
    markdown: ParsedMarkdown | None = None
