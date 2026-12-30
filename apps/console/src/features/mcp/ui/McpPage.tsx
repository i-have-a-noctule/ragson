import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { AgentIcon, CableIcon, ListChecksIcon } from "@/shared/ui/icons";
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
import type { ToolsByName } from "./CapabilityTile";
import { McpCapabilitiesTab } from "./McpCapabilitiesTab";
import { McpConnectTab } from "./McpConnectTab";
import { McpStatTiles } from "./McpStatTiles";
import { UnreachableServerAlert } from "./UnreachableServerAlert";

const isMcpTab = (value: string): value is McpTab =>
	MCP_TABS.some((tab) => tab === value);

interface McpTabsProps {
	status: McpStatus;
	search: McpSearch;
	onSearchChange: (search: McpSearch) => void;
	renderStoreCapability: RenderStoreCapability;
}

type RenderStoreCapability = (toolsByName: ToolsByName) => ReactNode;

function McpTabs({
	status,
	search,
	onSearchChange,
	renderStoreCapability,
}: McpTabsProps) {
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
				<TabsPrimitive.Trigger value="capabilities" className="view-tab">
					<ListChecksIcon size={14} aria-hidden="true" />
					Capabilities
				</TabsPrimitive.Trigger>
			</TabsPrimitive.List>
			<TabsPrimitive.Content value="connect" className="mcp-tab">
				<McpConnectTab
					status={status}
					search={search}
					onSearchChange={onSearchChange}
				/>
			</TabsPrimitive.Content>
			<TabsPrimitive.Content value="capabilities" className="mcp-tab">
				<McpCapabilitiesTab
					tools={status.tools}
					renderStoreCapability={renderStoreCapability}
				/>
			</TabsPrimitive.Content>
		</TabsPrimitive.Root>
	);
}

export function McpPage({
	search,
	renderStoreCapability,
}: {
	search: McpSearch;
	/** The capability of Storage, which depends on this feature, so the route passes it in. */
	renderStoreCapability: RenderStoreCapability;
}) {
	const statusQuery = useQuery(mcpStatusQueryOptions());
	const navigate = useNavigate();
	const showSearch = (nextSearch: McpSearch) =>
		void navigate({ to: "/mcp", search: nextSearch, resetScroll: false });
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
						renderStoreCapability={renderStoreCapability}
					/>
				</>
			)}
		</div>
	);
}
