import type {
	FileRouteGroupName,
	TabularStrategy,
} from "@/features/knowledge-bases";
import {
	type AgentToolSummary,
	meetsCondition,
	type StrategyParameterCatalog,
} from "@/features/strategies";
import {
	CONTEXT_DELIVERY,
	type ContenderDraft,
	modelKeyOf,
} from "./contender-draft";

export interface ContenderTool {
	name: AgentToolSummary["name"];
	label: string;
	/** Why the model of this contender can not use the tool; null when it can. */
	offReason: string | null;
	/** The model gets the tool only after a search finds the card of a table. */
	waitsForTableCard: boolean;
}

type FileNeed = Exclude<NonNullable<AgentToolSummary["need"]>, "graph_store">;

const TURNED_OFF_REASON = "its setting is off";
const ROWS_AS_TEXT_REASON = "its index keeps the rows of a table as text";
const NO_TOOL_CALLING_REASON = "the model can not call tools";
const MISSING_FILES_REASONS: Record<FileNeed, string> = {
	tables: "this knowledge base has no tables",
	documents: "this knowledge base has no documents",
};

// A spreadsheet is parsed to text too, and the document tool reads every parse.
const ROUTES_THAT_MEET: Record<FileNeed, readonly FileRouteGroupName[]> = {
	tables: ["tables"],
	documents: ["documents", "tables"],
};

const isFileNeed = (need: AgentToolSummary["need"]): need is FileNeed =>
	need === "tables" || need === "documents";

/**
 * The tools of the model, each on or off for this contender. Classic RAG has no tool, which is not
 * a problem to explain, so the search tool is left out there.
 */
export function contenderToolsOf(
	contender: Pick<ContenderDraft, "parameters" | "languageModel">,
	catalog: StrategyParameterCatalog,
	assetRoutes: ReadonlySet<FileRouteGroupName> | null,
	tableHandling: TabularStrategy | null,
	modelsWithoutTools: ReadonlySet<string>,
): ContenderTool[] {
	return (catalog.agent_tools ?? []).flatMap((tool) => {
		const isEnabled =
			!tool.enabled_by ||
			meetsCondition(tool.enabled_by, catalog.parameters, contender.parameters);
		const belongsToOtherMode =
			!isEnabled && tool.enabled_by?.parameter === CONTEXT_DELIVERY;
		// An architecture with an index queries a table after a search finds its card.
		const needsTableCard = catalog.uses_index && tool.need === "tables";
		if (belongsToOtherMode || (needsTableCard && lacksFiles(tool, assetRoutes)))
			return [];
		const offReason = isEnabled
			? unmetNeedOf(tool, assetRoutes)
			: TURNED_OFF_REASON;
		const cardReason = needsTableCard
			? cardReasonOf(contender, tableHandling, modelsWithoutTools)
			: null;
		return {
			name: tool.name,
			label: tool.label,
			offReason: cardReason ?? offReason,
			waitsForTableCard: needsTableCard && cardReason === null,
		};
	});
}

function cardReasonOf(
	{ languageModel }: Pick<ContenderDraft, "languageModel">,
	tableHandling: TabularStrategy | null,
	modelsWithoutTools: ReadonlySet<string>,
): string | null {
	if (tableHandling === "rows_as_text") return ROWS_AS_TEXT_REASON;
	const canNotCallTools =
		languageModel !== null && modelsWithoutTools.has(modelKeyOf(languageModel));
	return canNotCallTools ? NO_TOOL_CALLING_REASON : null;
}

const lacksFiles = (
	{ need }: AgentToolSummary,
	assetRoutes: ReadonlySet<FileRouteGroupName> | null,
): boolean =>
	isFileNeed(need) &&
	assetRoutes !== null &&
	!ROUTES_THAT_MEET[need].some((route) => assetRoutes.has(route));

function unmetNeedOf(
	tool: AgentToolSummary,
	assetRoutes: ReadonlySet<FileRouteGroupName> | null,
): string | null {
	return isFileNeed(tool.need) && lacksFiles(tool, assetRoutes)
		? MISSING_FILES_REASONS[tool.need]
		: (tool.unavailable_reason ?? null);
}
