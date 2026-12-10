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
            "2. Call list_knowledge_bases. If none fits, call list_inbox_files, then "
            "create_knowledge_base_draft, get_knowledge_base_draft until ready, give the user "
            "review_url, and publish_knowledge_base_draft."
        )
    )
    return "\n".join(
        [
            f"Goal: {goal}",
            "",
            "1. Call get_status. Follow its next_steps first: the first admin, the models and "
            "the stores must be ready.",
            knowledge_base_step,
            "3. Call get_index_options, then build_index and get_index_build until ready. Build "
            "one index per chunking you want to compare.",
            "4. Call list_testsets. If none fits, create_testset, import_testset_file or "
            "generate_testset (then get_testset_generation until completed).",
            "5. Call list_architectures and list_query_enrichment_techniques. Choose the "
            "contenders that answer the goal. To isolate one parameter, use "
            "create_parameter_sweep; else create_experiment.",
            "6. Give the user tracking_url at once, then call get_experiment until status is "
            "completed.",
            "7. Read the verdict, the standings and the price of quality in the report. Use "
            "list_experiment_cases with case_filter disagree, and get_experiment_case, to "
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
