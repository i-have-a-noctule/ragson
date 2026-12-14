from functools import partial

from ragson_sdk.integrations.elasticsearch.gateway import (
    ELASTICSEARCH_ERRORS,
    ElasticsearchGateway,
)
from ragson_sdk.integrations.search_engine.lexical_store import SearchEngineLexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalStoreName
from ragson_sdk.tracing.base import TracingRuntime


class ElasticsearchLexicalStore(SearchEngineLexicalStore):
    name = LexicalStoreName.ELASTICSEARCH
    vendor_errors = ELASTICSEARCH_ERRORS

    def __init__(
        self,
        *,
        url: str,
        api_key: str | None = None,
        user: str | None = None,
        password: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(
            build_gateway=partial(
                ElasticsearchGateway, url=url, api_key=api_key, user=user, password=password
            ),
            tracing=tracing,
        )
