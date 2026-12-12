from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field

from ragson_agent.mcp.services import services_of
from ragson_agent.mcp.tools.status import current_status

STATUS_RESOURCE_URI = "ragson://status"


def compare_rag_configurations(
    goal: Annotated[str, Field(description="What the user wants to learn from the comparison.")],
    knowledge_base_id: str | None = None,
) -> str:
    """The steps to compare RAG configurations with Ragson, from a running app to a verdict."""
    knowledge_base_step = (
        f"2. Call get_knowledge_base with {knowledge_base_id!r} and check it has a ready index."
        if knowledge_base_id
        else (
            "2. Call get_knowledge_base. If none fits, read the inbox files in get_status, "
            "then upload_documents, get_knowledge_base until the draft is ready, give the user "
            "review_url, and finish_draft with publish."
        )
    )
    return "\n".join(
        [
            f"Goal: {goal}",
            "",
            "1. Call get_status. Follow its next_steps first: the first admin, the models and "
            "the stores must be ready.",
            knowledge_base_step,
            "3. Call get_catalog, then build_index and get_job until ready. Build one index per "
            "chunking you want to compare.",
            "4. Call get_testset. If none fits, create_testset with written cases, a file or "
            "generate (then get_job until completed).",
            "5. Call get_catalog for the architectures and query enrichment. Choose the "
            "contenders that answer the goal, and call create_experiment. To isolate one "
            "parameter, give one baseline contender and a sweep.",
            "6. Give the user tracking_url at once, then call get_job until the experiment "
            "finishes.",
            "7. Read the verdict, the standings and the price of quality in the report. Use "
            "get_experiment_case with case_filter disagree, then with a case_id, to "
            "explain why a contender wins.",
            "8. End with results_url and a short answer to the goal: who wins on quality, "
            "latency and cost, and by how much over the baseline.",
            "",
            "Never ask the user for a secret in the chat. For a connection that needs one, "
            "prepare_provider_connection returns a command for the user's terminal.",
        ]
    )


async def status_resource(ctx: Context) -> str:
    """The live state of Ragson: health, first-admin setup, model roles and stores."""
    return (await current_status(services_of(ctx))).model_dump_json()


def register_guidance(mcp: FastMCP) -> None:
    mcp.prompt(compare_rag_configurations)
    mcp.resource(STATUS_RESOURCE_URI, mime_type="application/json")(status_resource)
