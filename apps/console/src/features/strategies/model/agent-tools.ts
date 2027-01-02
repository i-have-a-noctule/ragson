import { formatParameterValue } from "./parameter-fields";
import type {
	AgentToolSummary,
	StrategyName,
	StrategyParameterCatalog,
} from "./strategy-types";

export interface AgentToolEntry {
	tool: AgentToolSummary;
	strategies: StrategyName[];
	architectures: string[];
	conditions: string[];
}

const NEED_CONDITIONS: Record<NonNullable<AgentToolSummary["need"]>, string> = {
	tables: "A CSV or Excel file in a knowledge base with an index",
	documents: "A PDF, a slide deck, a spreadsheet or another original document",
	graph_store: "A graph store connection in Storage",
};

/** Every tool that an architecture gives to its model, once, with the architectures that use it. */
export function agentToolEntriesOf(
	catalogs: readonly StrategyParameterCatalog[],
): AgentToolEntry[] {
	const entries = new Map<AgentToolSummary["name"], AgentToolEntry>();
	for (const catalog of catalogs) {
		for (const tool of catalog.agent_tools ?? []) {
			const entry = entries.get(tool.name) ?? {
				tool,
				strategies: [],
				architectures: [],
				conditions: conditionsOf(tool, catalog),
			};
			entry.strategies.push(catalog.strategy);
			entry.architectures.push(catalog.short_label);
			entries.set(tool.name, entry);
		}
	}
	return [...entries.values()];
}

function conditionsOf(
	tool: AgentToolSummary,
	catalog: StrategyParameterCatalog,
): string[] {
	const condition = tool.enabled_by;
	const spec = catalog.parameters.find(
		({ name }) => name === condition?.parameter,
	);
	const setting =
		condition && spec
			? [`${spec.title}: ${formatParameterValue(spec, condition.equals)}`]
			: [];
	const need = tool.need ? [NEED_CONDITIONS[tool.need]] : [];
	return [...setting, ...need];
}
