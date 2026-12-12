from collections.abc import Sequence

from pydantic import BaseModel, ConfigDict

QueryValue = str | int | float | bool | Sequence[str] | None


class FrozenModel(BaseModel):
    model_config = ConfigDict(frozen=True)


class UploadFile(FrozenModel):
    field_name: str
    file_name: str
    content: bytes
    content_type: str = "application/octet-stream"


class InboxFile(FrozenModel):
    path: str
    size_bytes: int
