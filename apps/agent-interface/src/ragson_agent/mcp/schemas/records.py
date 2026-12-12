from typing import Literal

from pydantic import Field

from ragson_agent.mcp.schemas.common import ApiReadModel

RecordKind = Literal["knowledge_bases", "indexes", "testsets", "experiments", "evaluators"]


class DeleteFailure(ApiReadModel):
    id: str
    detail: str


class DeleteResult(ApiReadModel):
    deleted: list[str]
    failures: list[DeleteFailure] = Field(
        description="The records that stayed, each with the reason."
    )
