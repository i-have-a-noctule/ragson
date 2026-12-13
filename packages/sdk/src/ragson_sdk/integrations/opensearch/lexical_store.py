from functools import partial

from ragson_sdk.integrations.opensearch.gateway import OPENSEARCH_ERRORS, OpenSearchGateway
from ragson_sdk.integrations.search_engine.lexical_store import SearchEngineLexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalStoreName
from ragson_sdk.tracing.base import TracingRuntime


class OpenSearchLexicalStore(SearchEngineLexicalStore):
    name = LexicalStoreName.OPENSEARCH
    vendor_errors = OPENSEARCH_ERRORS

    def __init__(
        self,
        *,
        url: str,
        user: str | None = None,
        password: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(
            build_gateway=partial(OpenSearchGateway, url=url, user=user, password=password),
            tracing=tracing,
        )
