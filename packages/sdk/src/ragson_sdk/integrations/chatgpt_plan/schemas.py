from pydantic import BaseModel, ConfigDict

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolCall

OPENAI_API_BASE = "https://api.openai.com/v1"
LISTED_VISIBILITY = "list"


class WireModel(BaseModel):
    """OpenAI adds fields without notice, so an unknown one is ignored."""

    model_config = ConfigDict(frozen=True, extra="ignore")


class ErrorDetail(WireModel):
    code: str | None = None
    message: str | None = None
    param: str | None = None


class ErrorResponse(WireModel):
    error: ErrorDetail


class CachedTokenDetails(WireModel):
    cached_tokens: int = 0


class ResponseUsage(WireModel):
    input_tokens: int = 0
    output_tokens: int = 0
    input_tokens_details: CachedTokenDetails | None = None

    @property
    def cached_input_tokens(self) -> int:
        return self.input_tokens_details.cached_tokens if self.input_tokens_details else 0


class OutputContent(WireModel):
    text: str | None = None
    refusal: str | None = None


class OutputItem(WireModel):
    type: str
    content: tuple[OutputContent, ...] | None = None
    call_id: str = ""
    name: str = ""
    arguments: str = ""


class IncompleteDetails(WireModel):
    reason: str | None = None


class StreamedResponse(WireModel):
    error: ErrorDetail | None = None
    usage: ResponseUsage | None = None
    incomplete_details: IncompleteDetails | None = None


class StreamEvent(WireModel):
    type: str
    item: OutputItem | None = None
    response: StreamedResponse | None = None
    # An `error` event carries the fields of the error itself.
    code: str | None = None
    message: str | None = None
    param: str | None = None


class ListedModel(WireModel):
    slug: str
    visibility: str | None = None


class ModelListResponse(WireModel):
    models: tuple[ListedModel, ...]


class CollectedResponse(FrozenModel):
    text: str | None
    tool_calls: tuple[ToolCall, ...] = ()
    finish_reason: str
    usage: ResponseUsage | None = None
