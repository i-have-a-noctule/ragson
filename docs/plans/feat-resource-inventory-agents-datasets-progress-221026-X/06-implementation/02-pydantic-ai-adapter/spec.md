# Pydantic AI Adapter Implementation

## Overview

A Pydantic AI `Model` that delegates every request to an SDK `LanguageModel`. This is how agents use the user's single LLM configuration: the same provider, credentials, retries, secret redaction, tracing and cost as single calls.

## Files to Modify/Create

- `packages/rag-sdk/pyproject.toml`: via `uv add --package rag-sdk --optional pydantic-ai "pydantic-ai-slim==<pinned>"`, then add `pydantic-ai` to the `all` extra (the same CLI flow as other extras; never hand-edit).
- `apps/server/pyproject.toml`: via `uv add --package rag-server "pydantic-ai-slim==<pinned>"`.
- `packages/rag-sdk/src/rag_sdk/integrations/pydantic_ai/__init__.py` (new): exports `LanguageModelAgentModel`.
- `packages/rag-sdk/src/rag_sdk/integrations/pydantic_ai/messages.py` (new): `chat_messages(messages, instructions) -> tuple[ChatMessage, ...]`, `tool_specs(parameters) -> tuple[ToolSpec, ...]`, `model_response(result, model_name) -> ModelResponse`.
- `packages/rag-sdk/src/rag_sdk/integrations/pydantic_ai/language_model_adapter.py` (new): `LanguageModelAgentModel`.
- `.importlinter`: add `pydantic_ai` to the `vendor-sdks-confined` forbidden modules. Add `rag_sdk.language_models`, `rag_sdk.prompts` and `rag_sdk.knowledge` to its sources if they aren't there, so families can't import it.
- `packages/rag-sdk/tests/integrations/test_pydantic_ai_adapter.py` (new).

## Implementation Guidelines

The class names below match current Pydantic AI 1.x. Verify them against the pinned version (`pydantic_ai.models.Model`, `pydantic_ai.messages`).

```python
class LanguageModelAgentModel(Model):
    def __init__(self, *, language_model: LanguageModel, prompt_name: str) -> None:
        super().__init__()
        self._language_model = language_model
        self._prompt_name = prompt_name
        self.usage = ModelUsage()          # SDK usage incl. cost_usd, summed per call

    @property
    def model_name(self) -> str:
        return self._language_model.model_name

    @property
    def system(self) -> str:
        return "rag-sdk"

    async def request(self, messages, model_settings, model_request_parameters) -> ModelResponse:
        tools = tool_specs(model_request_parameters)
        completion_request = CompletionRequest(
            messages=chat_messages(messages),
            tools=tools,
            prompt_name=self._prompt_name,
            tool_choice=None if not tools else (
                "auto" if model_request_parameters.allow_text_output else "required"
            ),
        )
        result = await asyncio.to_thread(self._language_model.complete, completion_request)
        self.usage = self.usage.plus(result.usage)
        return model_response(result, self.model_name)
```

Mapping (`messages.py`):

| Pydantic AI | SDK `ChatMessage` |
|---|---|
| `ModelRequest.instructions` (str) | first `ChatMessage.system(...)` |
| `SystemPromptPart` | `role="system"` |
| `UserPromptPart` with str content | `role="user"` (non-str content → `TypeError`, since agents here only send text) |
| `ToolReturnPart` | `role="tool"`, `tool_call_id=part.tool_call_id`, `content=part.model_response_str()` |
| `RetryPromptPart` with `tool_name` | `role="tool"`, `tool_call_id`, `content=part.model_response()` |
| `RetryPromptPart` without `tool_name` | `role="user"`, `content=part.model_response()` |
| `ModelResponse` (history) | one `role="assistant"` message: text = joined `TextPart`s (or None), `tool_calls` = `ToolCall(call_id=p.tool_call_id, name=p.tool_name, arguments=p.args_as_dict())` |
| `ThinkingPart` | dropped |

- **Tools:** `[*function_tools, *output_tools]` → `ToolSpec(name=t.name, description=t.description or "", parameters_schema=t.parameters_json_schema)`.
- **Response:** `ModelResponse(parts=[TextPart(content)] if content else [] + [ToolCallPart(tool_name, args=dict, tool_call_id=call_id) ...], usage=RequestUsage(input_tokens=usage.prompt_tokens, output_tokens=usage.completion_tokens), model_name=model_name)`.
- **Errors:**
  - Do not catch. `LanguageModelAuthenticationError` must propagate (AGENTS.md).
  - `MalformedToolArgumentsError` (raised while parsing the provider response) is converted into a text response, `TextPart("Your tool call arguments were not valid JSON; call the tool again.")`, so Pydantic AI retries. Wrap only that error type.

## Dependencies

- `pydantic-ai-slim` (pinned).
- SDK `language_models` family.

## Integration Notes

- **One adapter per agent per run.** Its `usage` is read after the run and summed into the job's usage. Never share an adapter between concurrent runs.
- Server agents build it as `LanguageModelAgentModel(language_model=language_model, prompt_name=PromptName.X)`, where `language_model` comes from `ProviderFactory.language_model(key)`. That is the only model source.
- **Tests,** using `FakeLanguageModel.tool_script` from `rag_sdk.testing.language_models`:
  1. An agent with `output_type=SomeFrozenModel` gets a scripted `CompletionResult(tool_calls=(ToolCall(call_id="1", name="final_result", arguments={...}),))`; the run returns the parsed model.
  2. A function tool round trip (tool call → tool message with result → final output).
  3. `tool_choice == "required"` is sent when there's no text output.
  4. `adapter.usage` sums two calls.
  5. `LanguageModelAuthenticationError` propagates out of `agent.run`.
