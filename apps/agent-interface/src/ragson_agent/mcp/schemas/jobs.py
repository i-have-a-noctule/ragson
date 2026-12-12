from typing import Literal

from pydantic import Field

from ragson_agent.mcp.schemas.common import ProgressView, ToolOutput

JobKind = Literal["index_build", "testset_generation", "experiment"]


class JobReport(ToolOutput):
    kind: JobKind
    job_id: str = Field(description="Pass it to get_job with the same kind.")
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
