import { FileText, Search, ShieldCheck, Wrench } from "lucide-react";
import { useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { DataTable, type DataTableColumn } from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Input } from "@/shared/ui/input";
import type { McpToolStatus } from "../model/mcp-types";
import {
	TOOL_EFFECT_LABELS,
	toolEffectRank,
	toolsMatching,
} from "../model/tool-list";

const TOOL_COLUMNS: DataTableColumn<McpToolStatus>[] = [
	{
		id: "name",
		header: "Tool",
		icon: Wrench,
		sortValue: (tool) => tool.name,
		cell: (tool) => <span className="mc-mono">{tool.name}</span>,
	},
	{
		id: "effect",
		header: "Effect",
		icon: ShieldCheck,
		sortValue: (tool) => toolEffectRank(tool.effect),
		cell: (tool) => (
			<span className="tag">{TOOL_EFFECT_LABELS[tool.effect]}</span>
		),
	},
	{
		id: "description",
		header: "Description",
		icon: FileText,
		fill: true,
		cell: (tool) => tool.description,
	},
];

const toolCountLabel = (count: number) =>
	count === 1 ? "1 tool" : `${formatInt(count)} tools`;

export function McpToolsTab({ tools }: { tools: McpToolStatus[] }) {
	const [searchText, setSearchText] = useState("");
	const shownTools = toolsMatching(tools, searchText);
	return (
		<DataTable
			label="MCP tools"
			columns={TOOL_COLUMNS}
			rows={shownTools}
			rowKey={(tool) => tool.name}
			rowLabel={(tool) => tool.name}
			status="success"
			initialSort={{ columnId: "name", direction: "ascending" }}
			toolbar={
				<span className="table-filters">
					<Search size={14} aria-hidden="true" />
					<Input
						type="search"
						className="mcp-tool-search"
						aria-label="Search tools"
						placeholder="Search tools"
						value={searchText}
						onChange={(event) => setSearchText(event.target.value)}
					/>
				</span>
			}
			summary={toolCountLabel(shownTools.length)}
			empty={
				<EmptyState icon={Wrench} title="No tools">
					{tools.length === 0
						? "The tools of the MCP server show here when it runs."
						: "No tool matches the search."}
				</EmptyState>
			}
		/>
	);
}
