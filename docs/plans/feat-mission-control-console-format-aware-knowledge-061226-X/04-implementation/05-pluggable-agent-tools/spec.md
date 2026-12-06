# Pluggable agent tools

| | |
|---|---|
| **What changes** | The agentic loop uses `AgentTool` classes, one file for each tool. It gets two new tools, `read_document` and `query_table`, and three new parameters. |
| **Who notices** | The agentic architecture. Its Settings tab shows two new toggles and a row cap. |
| **Files** | 8 new · 6 edited · 0 deleted |
| **Depends on** | [Tables family](../01-tables-family/spec.md), [Source documents family](../04-source-documents-family/spec.md) |

## Today → Proposed

**Today.** `AgenticToolbox` holds three tool specs and an if-chain in one file. `follow_links` is enabled only when a graph store exists. The strategy takes `concept_lookup` and `graph_store` and builds the toolbox for each query.

**Proposed.**
- `AgentTool` is an ABC with `name`, `guidance`, `spec()` and a `@final run()`.
- Each tool lives in `strategies/agent_tools/<tool>.py`.
- The server gives the strategy a list of enabled tools. The toolbox dispatches by name and keeps the touched chunks.
- A new tool is one new file and one line in the server factory.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/__init__.py` | `NEW` | `+0` | Package marker. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/base.py` | `NEW` | `~+55` | `AgentTool`, `AgentToolContext`, `AgentToolOutput`. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/search.py` | `NEW` | `~+60` | `SearchTool`, moved from the toolbox. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/read_concept.py` | `NEW` | `~+50` | `ReadConceptTool`, moved from the toolbox. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/follow_links.py` | `NEW` | `~+45` | `FollowLinksTool`, moved from the toolbox. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/read_document.py` | `NEW` | `~+55` | `ReadDocumentTool` over a `SourceDocumentReader`. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/query_table.py` | `NEW` | `+67` | `QueryTableTool` over a `TableStore`. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/results.py` | `NEW` | `~+30` | `synthetic_chunk(...)`, `markdown_rows(...)`. |
| `packages/rag-sdk/src/rag_sdk/strategies/agentic_toolbox.py` | `EDIT` | `+12 −31` | The toolbox is a registry over `AgentTool`s. The spec builders and handlers move out. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py` | `EDIT` | `~+12 −16` | The constructor takes `tools: Sequence[AgentTool]`. The prompt gets the guidance of each tool. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic_prompts.py` | `EDIT` | `~+10 −4` | `ConversationRequest.tool_guidance` renders one line for each enabled tool. |
| `packages/rag-sdk/src/rag_sdk/chunks/schemas.py` | `EDIT` | `+3 −1` | `AgentToolName` adds `read_document` and `query_table`. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+32` | `AgenticParameters`: `read_document_tool`, `query_table_tool`, `max_query_rows`. |
| `apps/server/src/rag_server/application/strategies/factory.py` | `EDIT` | `~+15 −8` | `_agentic_strategy` builds the list of the three current tools (Unit 7). Module 06 adds the two new tools. |

## Steps

### Unit 7 — `refactor(strategies): move agentic tools into pluggable AgentTool classes`

- [ ] **1. Add the `AgentTool` base.** Use the shapes in `## Contracts`. `run()` validates the arguments and returns an `AgentToolOutput`.
    - *Done when* `uv run pyright packages/rag-sdk` passes.
- [ ] **2. Move `search`, `read_concept` and `follow_links` into their own files.** Keep their specs, descriptions and output text the same, character for character.
    - *Done when* an agentic run on the built-in knowledge base gives the same tool trace as before.
- [ ] **3. Change the toolbox into a registry.** Follow `## Changes`.
    - *Done when* an unknown tool name still returns `unknown tool: <name>`.
- [ ] **4. Give the strategy a list of tools.** Replace the `concept_lookup` and `graph_store` arguments with `tools`. Give `follow_links` only when a graph store exists, in the server factory.
    - *Done when* the agentic run without a graph store does not list `follow_links`.
- [ ] **5. Render the tool guidance in the navigation prompt.** Keep `AGENTIC_NAVIGATE` and `AGENTIC_NAVIGATE_WITHOUT_GRAPH`. Select the prompt from the presence of `follow_links`.
    - *Done when* the prompt text for the three current tools matches the current text.

### Unit 8 — `feat(strategies): add read_document and query_table agent tools`

- [ ] **6. Extend `AgentToolName` and `AgenticParameters`.** Follow `## Changes`. Then run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `GET /rag/strategies/parameters` lists the three new agentic parameters.
- [ ] **7. Add `ReadDocumentTool`.** It reads with `SourceDocumentReader`. A tabular file returns: "This file is a table. Search for its table profile, then use query_table." A missing file returns `document not found: <file_name>`.
    - *Done when* a run on the PPTX test file reads the deck through the tool.
- [ ] **8. Add `QueryTableTool`.** Follow `## Changes`. It returns every `TableError` as text, so that the agent can correct its SQL.
    - *Done when* "What is the total of approved Hotel expenses?" gives a `SELECT SUM(...)` call and the exact total.

> [!WARNING]
> Keep the tool output text of the three moved tools the same. The run viewer parses `read_concept` arguments and `search` result lines (`run-walkthrough.ts`).

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/strategies/agentic_toolbox.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/agentic_toolbox.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/agentic_toolbox.py
@@ -93,50 +93,31 @@ class AgenticToolbox:
 class AgenticToolbox:
     def __init__(
         self,
         *,
-        search_retriever: Retriever,
-        concept_lookup: ConceptLookup,
-        graph_store: GraphStore | None,
-        knowledge_base_ids: Sequence[str],
-        index_id: str,
-        concept_filter: ConceptFilter | None,
-        search_result_count: int,
+        tools: Sequence[AgentTool],
+        context: AgentToolContext,
         max_tool_result_characters: int,
     ) -> None:
-        self._search_retriever = search_retriever
-        self._concept_lookup = concept_lookup
-        self._graph_store = graph_store
-        self._knowledge_base_ids = tuple(knowledge_base_ids)
-        self._index_id = index_id
-        self._concept_filter = concept_filter
-        self._search_result_count = search_result_count
+        self._tools_by_name = {tool.name: tool for tool in tools}
+        self._context = context
         self._max_tool_result_characters = max_tool_result_characters
         self._touched_chunks: dict[str, RetrievedChunk] = {}
 
     @property
     def touched_chunks(self) -> tuple[RetrievedChunk, ...]:
         return tuple(self._touched_chunks.values())
 
     def tool_specs(self) -> tuple[ToolSpec, ...]:
-        base_specs = (search_tool_spec(self._search_result_count), read_concept_tool_spec())
-        if self._graph_store is None:
-            return base_specs
-        return (*base_specs, follow_links_tool_spec())
+        return tuple(tool.spec() for tool in self._tools_by_name.values())
 
     def execute(self, call: ToolCall) -> str:
+        tool = self._tools_by_name.get(call.name)
+        if tool is None:
+            return f"unknown tool: {call.name}"
         try:
-            tool_output = self._dispatch(call)
+            output = tool.run(call.arguments, self._context)
         except ValidationError as error:
             return f"invalid arguments for {call.name}: {error}"
-        return tool_output[: self._max_tool_result_characters]
-
-    def _dispatch(self, call: ToolCall) -> str:
-        if call.name == SEARCH_TOOL_NAME:
-            return self._execute_search(SearchToolArguments.model_validate(call.arguments))
-        if call.name == READ_CONCEPT_TOOL_NAME:
-            return self._execute_read_concept(ConceptToolArguments.model_validate(call.arguments))
-        if call.name == FOLLOW_LINKS_TOOL_NAME and self._graph_store is not None:
-            return self._execute_follow_links(
-                self._graph_store, ConceptToolArguments.model_validate(call.arguments)
-            )
-        return f"unknown tool: {call.name}"
+        for chunk in output.touched_chunks:
+            self._touched_chunks.setdefault(chunk.chunk_id, chunk)
+        return output.text[: self._max_tool_result_characters]
```

> [!DECISION]
> The search result count moves from the toolbox into `SearchTool`'s constructor. Each tool owns its own tuning, so the toolbox has no tool-specific fields.

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -420,13 +420,45 @@ class AgenticParameters(StrategyParameters):
     max_tool_result_characters: int = Field(
         default=DEFAULT_AGENT_MAX_TOOL_RESULT_CHARACTERS,
         ge=500,
         le=20000,
         title="Characters per tool result",
         description=(
             "Each tool result is cut to this length before it enters the agent's context, "
             "which keeps long concepts from bloating every later turn."
         ),
         json_schema_extra=parameter_guidance(
             recommended_range="2000-8000", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
         ),
     )
+    read_document_tool: bool = Field(
+        default=True,
+        title="Read whole documents",
+        description=(
+            "Lets the agent read the full text of an original document named in a chunk "
+            "breadcrumb. It works only on an index built with breadcrumbs."
+        ),
+        json_schema_extra=parameter_guidance(
+            recommended_range="on", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
+        ),
+    )
+    query_table_tool: bool = Field(
+        default=True,
+        title="Query tables with SQL",
+        description=(
+            "Lets the agent run one read-only SQL query on a CSV or Excel table. "
+            "It works only when the knowledge base stores tables."
+        ),
+        json_schema_extra=parameter_guidance(
+            recommended_range="on", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
+        ),
+    )
+    max_query_rows: int = Field(
+        default=DEFAULT_AGENT_MAX_QUERY_ROWS,
+        ge=1,
+        le=500,
+        title="Rows per table query",
+        description="A table query returns at most this many rows to the agent.",
+        json_schema_extra=parameter_guidance(
+            recommended_range="20-100", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
+        ),
+    )
```

### `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/query_table.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/strategies/agent_tools/query_table.py
@@ -0,0 +1,67 @@
+from typing import ClassVar
+
+from typing_extensions import override
+
+from rag_sdk.chunks.schemas import AgentToolName
+from rag_sdk.core.schemas import FrozenModel
+from rag_sdk.language_models.schemas import ToolSpec
+from rag_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
+from rag_sdk.strategies.agent_tools.results import markdown_rows, synthetic_chunk
+from rag_sdk.tables.base import TableStore
+from rag_sdk.tables.errors import TableError
+from rag_sdk.tables.schemas import TableQueryRequest, table_resource
+
+
+class QueryTableArguments(FrozenModel):
+    table_id: str
+    sql: str
+
+
+class QueryTableTool(AgentTool[QueryTableArguments]):
+    name: ClassVar[AgentToolName] = "query_table"
+    arguments_model = QueryTableArguments
+    guidance: ClassVar[str] = (
+        "query_table: run one read-only SELECT on a table named in a table profile. "
+        "Use the table id as the table name. Use it for counts, sums, filters and exact values."
+    )
+
+    def __init__(self, *, table_store: TableStore, max_rows: int) -> None:
+        self._table_store = table_store
+        self._max_rows = max_rows
+
+    @override
+    def spec(self) -> ToolSpec:
+        return ToolSpec(
+            name=self.name,
+            description=self.guidance,
+            parameters_schema={
+                "type": "object",
+                "properties": {
+                    "table_id": {"type": "string", "description": "Table id from a table profile"},
+                    "sql": {"type": "string", "description": "One SQLite SELECT statement"},
+                },
+                "required": ["table_id", "sql"],
+            },
+        )
+
+    @override
+    def _run(self, arguments: QueryTableArguments, context: AgentToolContext) -> AgentToolOutput:
+        knowledge_base_id = next(
+            (kb for kb in context.knowledge_base_ids
+             if arguments.table_id in self._table_store.table_ids(kb)),
+            None,
+        )
+        if knowledge_base_id is None:
+            return AgentToolOutput(text=f"table not found: {arguments.table_id}")
+        try:
+            result = self._table_store.query(TableQueryRequest(
+                knowledge_base_id=knowledge_base_id, table_id=arguments.table_id,
+                sql=arguments.sql, max_rows=self._max_rows,
+            ))
+        except TableError as error:
+            return AgentToolOutput(text=f"query failed: {error}")
+        text = markdown_rows(result)
+        resource = table_resource(knowledge_base_id, arguments.table_id)
+        return AgentToolOutput(text=text, touched_chunks=(synthetic_chunk(
+            chunk_id=f"{resource}::query", knowledge_base_id=knowledge_base_id,
+            concept_path=f"tables/{arguments.table_id}.md", text=text, found_by=self.name),))
```

> [!WARNING]
> Name the touched chunk of each query with a different id when one run sends several queries to the same table. Add the call number to the id, or `setdefault` keeps only the first result.

## Contracts

```python
AgentToolName = Literal["search", "read_concept", "follow_links", "read_document", "query_table"]

class AgentToolContext(FrozenModel):
    knowledge_base_ids: tuple[str, ...]
    index_id: str
    concept_filter: ConceptFilter | None = None

class AgentToolOutput(FrozenModel):
    text: str
    touched_chunks: tuple[RetrievedChunk, ...] = ()

class AgentTool[ArgumentsT: FrozenModel](ABC):
    name: ClassVar[AgentToolName]
    arguments_model: ClassVar[type[FrozenModel]]
    guidance: ClassVar[str]          # one line in the navigation prompt

    @abstractmethod
    def spec(self) -> ToolSpec: ...

    @final
    def run(self, arguments: Mapping[str, JsonValue], context: AgentToolContext) -> AgentToolOutput:
        return self._run(self.arguments_model.model_validate(arguments), context)

    @abstractmethod
    def _run(self, arguments: ArgumentsT, context: AgentToolContext) -> AgentToolOutput: ...

class AgenticRAGStrategy(RAGStrategy):
    def __init__(self, *, language_model: LanguageModel, tools: Sequence[AgentTool],
                 parameters: AgenticParameters, tracing: TracingRuntime | None = None) -> None: ...

# Constructors of the five tools (built by the server factory)
SearchTool(search_retriever: Retriever, search_result_count: int)
ReadConceptTool(concept_lookup: ConceptLookup)
FollowLinksTool(concept_lookup: ConceptLookup, graph_store: GraphStore)
ReadDocumentTool(document_reader: SourceDocumentReader)
QueryTableTool(table_store: TableStore, max_rows: int)
```
