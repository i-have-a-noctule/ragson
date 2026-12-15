from ragson_sdk.integrations.document_parser_http.schemas import ParserAnswer


class MistralPage(ParserAnswer):
    index: int
    markdown: str


class MistralOcrUsage(ParserAnswer):
    pages_processed: int


class MistralOcrResult(ParserAnswer):
    pages: tuple[MistralPage, ...]
    usage_info: MistralOcrUsage | None = None
