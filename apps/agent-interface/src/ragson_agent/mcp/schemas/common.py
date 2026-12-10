from pydantic import BaseModel, ConfigDict, JsonValue


class ToolOutput(BaseModel):
    model_config = ConfigDict(frozen=True)


class ApiReadModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class ApiPayload(ToolOutput):
    result: JsonValue
    ui_url: str | None = None
    next_step: str | None = None


class ProviderSelection(ToolOutput):
    connection_id: str
    model: str


class ProgressView(ApiReadModel):
    step: str
    done: int
    total: int
