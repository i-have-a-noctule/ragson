import type { FileRouteGroupName } from "@/features/knowledge-bases";
import {
	type AgentToolSummary,
	meetsCondition,
	type StrategyParameterCatalog,
} from "@/features/strategies";
import { CONTEXT_DELIVERY, type ContenderDraft } from "./contender-draft";

export interface ContenderTool {
	name: AgentToolSummary["name"];
	label: string;
	/** Why the model of this contender can not use the tool; null when it can. */
	offReason: string | null;
}

type FileNeed = Exclude<NonNullable<AgentToolSummary["need"]>, "graph_store">;

const TURNED_OFF_REASON = "turned off in the settings of this contender";
const MISSING_FILES_REASONS: Record<FileNeed, string> = {
	tables: "this knowledge base has no tables",
	documents: "this knowledge base has no documents",
};

const isFileNeed = (need: AgentToolSummary["need"]): need is FileNeed =>
	need === "tables" || need === "documents";

/**
 * The tools of the model, each on or off for this contender. Classic RAG has no tool, which is not
 * a problem to explain, so the search tool is left out there.
 */
export function contenderToolsOf(
	contender: Pick<ContenderDraft, "parameters">,
	catalog: StrategyParameterCatalog,
	assetRoutes: ReadonlySet<FileRouteGroupName> | null,
): ContenderTool[] {
	return (catalog.agent_tools ?? []).flatMap((tool) => {
		const isEnabled =
			!tool.enabled_by ||
			meetsCondition(tool.enabled_by, catalog.parameters, contender.parameters);
		const belongsToOtherMode =
			!isEnabled && tool.enabled_by?.parameter === CONTEXT_DELIVERY;
		if (belongsToOtherMode) return [];
		return {
			name: tool.name,
			label: tool.label,
			offReason: isEnabled ? unmetNeedOf(tool, assetRoutes) : TURNED_OFF_REASON,
		};
	});
}

function unmetNeedOf(
	{ need, unavailable_reason }: AgentToolSummary,
	assetRoutes: ReadonlySet<FileRouteGroupName> | null,
): string | null {
	const lacksFiles =
		isFileNeed(need) && assetRoutes !== null && !assetRoutes.has(need);
	return lacksFiles
		? MISSING_FILES_REASONS[need]
		: (unavailable_reason ?? null);
}
