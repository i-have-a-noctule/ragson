import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	AgentIcon,
	CableIcon,
	MessageSquareIcon,
	WrenchIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { mcpStatusQueryOptions } from "../api/mcp-queries";
import {
	DEFAULT_MCP_TAB,
	MCP_TABS,
	type McpSearch,
	type McpTab,
} from "../model/mcp-search";
import type { McpStatus } from "../model/mcp-types";
import { McpConnectTab } from "./McpConnectTab";
import { McpExamplesTab } from "./McpExamplesTab";
import { McpStatTiles } from "./McpStatTiles";
import { McpToolsTab } from "./McpToolsTab";

const isMcpTab = (value: string): value is McpTab =>
	MCP_TABS.some((tab) => tab === value);

function UnreachableServerAlert({ onRetry }: { onRetry: () => void }) {
	return (
		<Alert>
			<strong>The MCP server is not running</strong>
			<span>
				Start it with <code>make dev-mcp</code>, or start the whole stack with{" "}
				<code>make up</code>. Every host keeps its history.
			</span>
			<Button type="button" variant="quiet" onClick={onRetry}>
				Try again
			</Button>
		</Alert>
	);
}

interface McpTabsProps {
	status: McpStatus;
	search: McpSearch;
	onSearchChange: (search: McpSearch) => void;
}

function McpTabs({ status, search, onSearchChange }: McpTabsProps) {
	return (
		<TabsPrimitive.Root
			value={search.tab ?? DEFAULT_MCP_TAB}
			onValueChange={(value) => {
				if (isMcpTab(value)) onSearchChange({ ...search, tab: value });
			}}
			className="mcp-tabs"
		>
			<TabsPrimitive.List className="view-tabs view-tabs-line" aria-label="MCP">
				<TabsPrimitive.Trigger value="connect" className="view-tab">
					<CableIcon size={14} aria-hidden="true" />
					Connect
				</TabsPrimitive.Trigger>
				<TabsPrimitive.Trigger value="examples" className="view-tab">
					<MessageSquareIcon size={14} aria-hidden="true" />
					What to ask
				</TabsPrimitive.Trigger>
				<TabsPrimitive.Trigger value="tools" className="view-tab">
					<WrenchIcon size={14} aria-hidden="true" />
					Tools
					<span className="view-tab-count">{status.tools.length}</span>
				</TabsPrimitive.Trigger>
			</TabsPrimitive.List>
			<TabsPrimitive.Content value="connect" className="mcp-tab">
				<McpConnectTab
					status={status}
					selectedHostId={search.host}
					onSelectHost={(host) => onSearchChange({ ...search, host })}
				/>
			</TabsPrimitive.Content>
			<TabsPrimitive.Content value="examples" className="mcp-tab">
				<McpExamplesTab />
			</TabsPrimitive.Content>
			<TabsPrimitive.Content value="tools" className="mcp-tab">
				<McpToolsTab tools={status.tools} />
			</TabsPrimitive.Content>
		</TabsPrimitive.Root>
	);
}

export function McpPage({ search }: { search: McpSearch }) {
	const statusQuery = useQuery(mcpStatusQueryOptions());
	const navigate = useNavigate();
	const showSearch = (nextSearch: McpSearch) =>
		void navigate({ to: "/mcp", search: nextSearch });
	const retry = () => void statusQuery.refetch();

	return (
		<div className="workspace-section">
			<PageHeader
				icon={AgentIcon}
				title="MCP"
				description="Connect coding agents to Ragson through its MCP server, then ask them to build, run and compare for you."
			/>
			{statusQuery.isPending && (
				<Loader size="page" label="Loading the MCP status" />
			)}
			{statusQuery.isError && (
				<Alert>
					<span>
						{messageOf(statusQuery.error, "Could not read the MCP status.")}
					</span>
					<Button type="button" variant="quiet" onClick={retry}>
						Try again
					</Button>
				</Alert>
			)}
			{statusQuery.isSuccess && (
				<>
					<McpStatTiles status={statusQuery.data} />
					{statusQuery.data.server_state === "unreachable" && (
						<UnreachableServerAlert onRetry={retry} />
					)}
					<McpTabs
						status={statusQuery.data}
						search={search}
						onSearchChange={showSearch}
					/>
				</>
			)}
		</div>
	);
}
