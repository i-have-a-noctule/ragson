from rag_sdk.language_models.schemas import ToolCall
from rag_sdk.strategies.agent_tools.base import AgentToolContext
from rag_sdk.strategies.agentic_toolbox import AgenticToolbox
from rag_sdk.strategies.rag_strategies.agentic_prompts import (
    NAVIGATION_INSTRUCTION,
    AgentNavigationPrompt,
    ConversationRequest,
)

CONTEXT = AgentToolContext(knowledge_base_ids=("sales",), index_id="default")


def test_toolbox_reports_unknown_tools_and_bad_arguments():
    toolbox = AgenticToolbox(tools=(), context=CONTEXT, max_tool_result_characters=100)
    assert toolbox.execute(ToolCall(call_id="1", name="drop_tables", arguments={})) == (
        "unknown tool: drop_tables"
    )
    assert toolbox.tool_specs() == ()


def test_navigation_prompt_text_is_unchanged_without_extra_tools():
    prompt = AgentNavigationPrompt()
    request = ConversationRequest(question="What grew?", messages=())
    assert prompt.generate(request).endswith(f"\n\n{NAVIGATION_INSTRUCTION}\n\nWhat grew?")


def test_navigation_prompt_lists_extra_tool_guidance():
    prompt = AgentNavigationPrompt()
    request = ConversationRequest(
        question="What grew?", messages=(), tool_guidance=("query_table: run one SELECT.",)
    )
    assert "More tools:\n- query_table: run one SELECT.\n\nWhat grew?" in prompt.generate(request)
