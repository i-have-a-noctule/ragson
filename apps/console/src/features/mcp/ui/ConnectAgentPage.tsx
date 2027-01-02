import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ComponentType, type ReactNode, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ArrowLeftIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { useSkipAgentStep } from "../api/mcp-mutations";
import { agentStepQueryOptions } from "../api/mcp-queries";
import {
	type ConnectAgentSearch,
	installWayOf,
} from "../model/connect-agent-search";
import { connectedHostOf, hostConnectionsOf } from "../model/host-connection";
import {
	DEFAULT_HOST_ID,
	MCP_HOSTS,
	type McpHost,
	type McpHostId,
} from "../model/mcp-hosts";
import { AgentConnected } from "./AgentConnected";
import { AgentInstall } from "./AgentInstall";
import { AgentPicker } from "./AgentPicker";
import { HostMark } from "./HostMark";
import { UnreachableServerAlert } from "./UnreachableServerAlert";

/** The bowler of the setup screen, with the mark of the agent on its plinth. The first call lights it. */
function AgentPlinth({ host, isLit }: { host: McpHost; isLit: boolean }) {
	return (
		<div className="connect-agent-photo" data-lit={isLit}>
			<img src="/sign-in-bowler.jpg" alt="" />
			<HostMark host={host} />
		</div>
	);
}

/** A gate screen outside the three navigation levels: it follows the admin setup. */
/** The props of the gate screen layout that the route passes in, so this feature imports no other. */
export interface GateLayoutProps {
	title: ReactNode;
	description: string;
	children: ReactNode;
	visual?: ReactNode;
	back?: ReactNode;
	isWide?: boolean;
}

interface ConnectAgentPageProps {
	search: ConnectAgentSearch;
	layout: ComponentType<GateLayoutProps>;
}

export function ConnectAgentPage({
	search,
	layout: GateLayout,
}: ConnectAgentPageProps) {
	const navigate = useNavigate();
	const skipAgentStep = useSkipAgentStep();
	const statusQuery = useQuery(agentStepQueryOptions());
	const [pickedHostId, setPickedHostId] = useState<McpHostId>(
		search.host ?? DEFAULT_HOST_ID,
	);
	const status = statusQuery.data;
	const connected = connectedHostOf(hostConnectionsOf(status), search.host);
	const shownHostId = search.host ?? pickedHostId;
	const host =
		connected?.host ?? MCP_HOSTS.find(({ id }) => id === shownHostId);
	if (!host) return null;

	const showSearch = (nextSearch: ConnectAgentSearch) =>
		void navigate({
			to: "/welcome",
			search: nextSearch,
			// Another agent is another screen; the install tabs of one agent are not.
			resetScroll: nextSearch.host !== search.host,
		});
	// A skip that the server could not save must not hold the user on this screen.
	const skip = () =>
		skipAgentStep.mutate(undefined, {
			onSettled: () => void navigate({ to: "/experiments" }),
		});
	const retry = () => void statusQuery.refetch();
	const skipAction = (
		<Button
			type="button"
			variant="quiet"
			disabled={skipAgentStep.isPending}
			onClick={skip}
		>
			Skip for now
		</Button>
	);
	const plinth = <AgentPlinth host={host} isLit={connected !== undefined} />;

	if (connected)
		return (
			<GateLayout
				visual={plinth}
				title={
					<span className="connect-agent-title" role="status">
						<HostMark host={host} />
						{host.label} is connected
					</span>
				}
				// A check such as "claude mcp list" connects too, while the open session still has its old servers.
				description={`Start a new session in ${host.label}, then give it a first prompt. It reads the options and the next step from Ragson.`}
				isWide
			>
				<AgentConnected />
			</GateLayout>
		);

	if (!search.host)
		return (
			<GateLayout
				visual={plinth}
				title="Connect your coding agent"
				description="Ragson works best from the agent you already use. Connect it once, then ask it to build, run and compare for you."
				isWide
			>
				<AgentPicker
					selected={host}
					onSelect={setPickedHostId}
					onContinue={() => showSearch({ host: host.id })}
					skipAction={skipAction}
				/>
			</GateLayout>
		);

	const way = installWayOf(host, search.way);
	return (
		<GateLayout
			visual={plinth}
			back={
				<Button
					type="button"
					variant="quiet"
					className="connect-agent-back"
					onClick={() => {
						setPickedHostId(host.id);
						showSearch({});
					}}
				>
					<ArrowLeftIcon size={14} aria-hidden="true" />
					All agents
				</Button>
			}
			title={
				<span className="connect-agent-title">
					<HostMark host={host} />
					Add Ragson to {host.label}
				</span>
			}
			description={
				way === "prompt"
					? "Your agent installs Ragson by itself, then tests it."
					: "Add it yourself, then test it from your agent."
			}
			isWide
		>
			<div className="connect-agent-body scroll-visible">
				{statusQuery.isPending && (
					<Loader size="block" label="Loading the MCP status" />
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
				{status?.server_state === "unreachable" && (
					<UnreachableServerAlert onRetry={retry} />
				)}
				{status && (
					<AgentInstall
						host={host}
						mcpUrl={status.mcp_url}
						way={way}
						onWayChange={(nextWay) =>
							showSearch({ host: host.id, way: nextWay })
						}
					/>
				)}
			</div>
			<div className="connect-agent-wait">
				{status?.server_state === "running" && (
					<>
						<p className="mcp-connection-state">
							<span
								className="signal-led"
								data-level="busy"
								aria-hidden="true"
							/>
							<span>
								Waiting for {host.label} on{" "}
								<span className="mc-mono">{status.mcp_url}</span>
							</span>
						</p>
						<p className="mcp-step-text">
							This screen continues by itself. If your agent says that the test
							works and this screen still waits, its ragson entry points to
							another Ragson. Give that entry the address above.
						</p>
					</>
				)}
				{skipAction}
			</div>
		</GateLayout>
	);
}
