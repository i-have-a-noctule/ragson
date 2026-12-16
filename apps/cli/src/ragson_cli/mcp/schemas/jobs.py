from typing import Literal

from pydantic import Field

from ragson_cli.mcp.schemas.common import ProgressView, ToolOutput

JobKind = Literal["index_build", "entity_graph_build", "testset_generation", "experiment"]


class JobReport(ToolOutput):
    kind: JobKind
    job_id: str = Field(description="The id of the job. next_step names the tool that reads it.")
    knowledge_base_id: str | None = None
    status: str = Field(description="The status the server reports, unchanged.")
    is_finished: bool
    progress: ProgressView | None
    error: str | None = None
    testset_id: str | None = Field(
        default=None, description="The testset a completed generation made."
    )
    ui_url: str
    next_step: str
