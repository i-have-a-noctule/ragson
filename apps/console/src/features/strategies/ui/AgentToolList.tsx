import { CodeSnippet } from "@/shared/ui/CodeSnippet";
import { agentToolEntriesOf } from "../model/agent-tools";
import type { StrategyParameterCatalog } from "../model/strategy-types";

interface AgentToolListProps {
	catalogs: readonly StrategyParameterCatalog[];
	selected: StrategyParameterCatalog;
}

const SQL_TOOL_NAME = "query_table";
const SQL_EXAMPLE = `SELECT region, SUM(amount)
FROM sales_2024
WHERE year = 2024
GROUP BY region`;

/** The tools that the model can call while it answers, of every architecture. */
export function AgentToolList({ catalogs, selected }: AgentToolListProps) {
	return (
		<>
			<p className="hint">
				These are tools of the model that answers a question in an experiment.
				The MCP screen lists other tools, which coding agents use to drive
				Ragson.
			</p>
			<ul className="agent-tool-list">
				{agentToolEntriesOf(catalogs).map(
					({ tool, strategies, architectures, conditions }) => (
						<li key={tool.name} className="agent-tool">
							<div className="agent-tool-head">
								<h3 className="agent-tool-label">{tool.label}</h3>
								<code className="tag">{tool.name}</code>
								{strategies.includes(selected.strategy) && (
									<span className="tag tag-active">
										Used by {selected.short_label}
									</span>
								)}
							</div>
							<p className="agent-tool-description">{tool.description}</p>
							<dl className="agent-tool-facts">
								<dt>Architectures</dt>
								<dd>{architectures.join(", ")}</dd>
								<dt>Needs</dt>
								<dd>{conditions.join(" · ") || "Nothing else"}</dd>
							</dl>
							{tool.unavailable_reason && (
								<p className="hint">Off now: {tool.unavailable_reason}.</p>
							)}
							{tool.name === SQL_TOOL_NAME && (
								<CodeSnippet code={SQL_EXAMPLE} label="SQL example" />
							)}
						</li>
					),
				)}
			</ul>
		</>
	);
}
