from dataclasses import dataclass
from typing import Annotated, Final

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.mcp.annotations import DESTRUCTIVE
from ragson_agent.mcp.errors import MissingArgumentError
from ragson_agent.mcp.index_references import index_reference_of
from ragson_agent.mcp.payloads import segment
from ragson_agent.mcp.schemas.records import DeleteResult, RecordKind
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors

# The server caps nothing; this keeps one call reviewable by the user.
MAXIMUM_DELETED_RECORDS = 100


@dataclass(frozen=True)
class BatchDelete:
    path: str
    ids_field: str


BATCH_DELETES: Final[dict[RecordKind, BatchDelete]] = {
    "knowledge_bases": BatchDelete(
        path="/knowledge-bases/batch-delete", ids_field="knowledge_base_ids"
    ),
    "testsets": BatchDelete(path="/testsets/batch-delete", ids_field="testset_ids"),
    "experiments": BatchDelete(path="/experiments/batch-delete", ids_field="experiment_ids"),
    "evaluators": BatchDelete(path="/evaluators/batch-delete", ids_field="evaluator_ids"),
}


async def delete(
    ctx: Context,
    kind: RecordKind,
    ids: Annotated[list[str], Field(min_length=1, max_length=MAXIMUM_DELETED_RECORDS)],
    knowledge_base_id: Annotated[
        str | None, Field(description="Needed for indexes: the knowledge base that holds them.")
    ] = None,
) -> DeleteResult:
    """Delete records of one kind. This can not be undone: confirm with the user first.

    A knowledge base goes with its indexes, and built-in evaluators can not be deleted. For
    indexes, pass knowledge_base_id and the delete_id of each index from get_knowledge_base.
    Returns what was deleted and why each other record stayed.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        if kind == "indexes":
            outcome = await _delete_indexes(services, ids, knowledge_base_id)
        else:
            batch = BATCH_DELETES[kind]
            outcome = await services.api.post(batch.path, json={batch.ids_field: ids})
    return DeleteResult.model_validate(outcome)


async def _delete_indexes(
    services: AgentServices, delete_ids: list[str], knowledge_base_id: str | None
) -> JsonValue:
    if knowledge_base_id is None:
        raise MissingArgumentError(
            argument="knowledge_base_id", reason="indexes are deleted from one knowledge base"
        )
    references = [index_reference_of(delete_id)._asdict() for delete_id in delete_ids]
    return await services.api.post(
        f"/knowledge-bases/{segment(knowledge_base_id)}/indexes/batch-delete",
        json={"indexes": references},
    )


def register_record_tools(mcp: FastMCP) -> None:
    mcp.tool(delete, annotations=DESTRUCTIVE)
