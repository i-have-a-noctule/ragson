from typing import ClassVar, override

from rag_sdk.core.logging import get_logger
from rag_sdk.language_models.errors import JsonOutputParseError
from rag_sdk.language_models.json_output import parse_json_string_array
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.prompts.base import Prompt
from rag_sdk.query_transformation.base import QueryTransformer
from rag_sdk.query_transformation.prompts import QueryVariantsPrompt, QueryVariantsRequest
from rag_sdk.query_transformation.schemas import (
    QueryTransformerName,
    QueryVariants,
    TransformRequest,
)

logger = get_logger(__name__)


class MultiQueryTransformer(QueryTransformer):
    name: ClassVar[QueryTransformerName] = QueryTransformerName.MULTI_QUERY
    prompt: ClassVar[Prompt] = QueryVariantsPrompt()

    @override
    def _transform(self, request: TransformRequest) -> QueryVariants:
        prompt_request = QueryVariantsRequest(
            query=request.query, variant_count=request.variant_count
        )
        completion = self._language_model.complete(
            CompletionRequest(
                messages=(ChatMessage.user(self.prompt.generate(prompt_request)),),
                prompt_name=self.prompt.name.value,
            )
        )
        try:
            variants = parse_json_string_array(completion.content)
        except JsonOutputParseError:
            logger.warning(
                "query_expansion_fallback_applied", requested_count=request.variant_count
            )
            return QueryVariants(queries=(), usage=completion.usage)
        requested_variants = tuple(variants[: request.variant_count])
        return QueryVariants(queries=requested_variants, usage=completion.usage)
