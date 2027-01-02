from base64 import b64encode
from enum import StrEnum
from typing import Literal

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel, JsonObject, ModelUsage

ChatRole = Literal["system", "user", "assistant", "tool"]
ToolChoice = Literal["auto", "required", "none"]
ImageMediaType = Literal["image/png", "image/jpeg", "image/webp"]


class LanguageModelName(StrEnum):
    LITELLM = "litellm"
    CHATGPT_PLAN = "chatgpt_plan"


class ToolCall(FrozenModel):
    call_id: str
    name: str
    arguments: JsonObject = Field(default_factory=dict)


class ToolSpec(FrozenModel):
    name: str
    description: str
    parameters_schema: JsonObject


class ImagePart(FrozenModel):
    media_type: ImageMediaType
    data: bytes = Field(repr=False)

    @property
    def data_uri(self) -> str:
        return f"data:{self.media_type};base64,{b64encode(self.data).decode()}"


class ChatMessage(FrozenModel):
    role: ChatRole
    content: str | None = None
    images: tuple[ImagePart, ...] = ()
    tool_call_id: str | None = None
    tool_calls: tuple[ToolCall, ...] = ()

    @classmethod
    def system(cls, content: str) -> "ChatMessage":
        return cls(role="system", content=content)

    @classmethod
    def user(cls, content: str) -> "ChatMessage":
        return cls(role="user", content=content)


class CompletionRequest(FrozenModel):
    messages: tuple[ChatMessage, ...] = Field(min_length=1)
    tools: tuple[ToolSpec, ...] = ()
    prompt_name: str | None = None
    prompt_version: str | None = None
    tool_choice: ToolChoice | None = None
    temperature: float | None = Field(default=None, ge=0, le=2)


class CompletionResult(FrozenModel):
    content: str | None
    tool_calls: tuple[ToolCall, ...] = ()
    finish_reason: str = ""
    usage: ModelUsage = ModelUsage()

    @property
    def text(self) -> str:
        return self.content or ""
