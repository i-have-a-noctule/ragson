import { useNow } from "@/shared/hooks/useNow";
import { formatDateTime } from "@/shared/lib/format";
import { TEST_PROMPT } from "../model/example-prompts";
import {
	HOST_CONNECTION_LABELS,
	type HostConnection,
} from "../model/host-connection";
import { formatTimeAgo } from "../model/time-ago";
import { CopyPromptButton } from "./CopyPromptButton";

const CLOCK_TICK_MS = 30_000;

export function McpConnectionCheck({
	connection,
}: {
	connection: HostConnection;
}) {
	const { host, state, clients, lastCallAt } = connection;
	const now = useNow(true, CLOCK_TICK_MS);
	const latestClient = clients[0];
	return (
		<>
			<h3>Check the connection</h3>
			<p className="mcp-step-text">Ask {host.label}:</p>
			<blockquote className="mcp-test-prompt">{TEST_PROMPT}</blockquote>
			<CopyPromptButton prompt={TEST_PROMPT} />
			{lastCallAt === null ? (
				<p className="mcp-connection-state" aria-live="polite">
					<span className="signal-led" data-level="busy" aria-hidden="true" />
					Waiting for {host.label}
				</p>
			) : (
				<p className="mcp-connection-state" aria-live="polite">
					<span
						className="signal-led"
						data-level={state === "active" ? "ok" : "idle"}
						aria-hidden="true"
					/>
					<span>
						{HOST_CONNECTION_LABELS[state]}. Last call{" "}
						<time dateTime={lastCallAt} title={formatDateTime(lastCallAt)}>
							{formatTimeAgo(lastCallAt, now)}
						</time>
						{latestClient?.client_version &&
							`, version ${latestClient.client_version}`}
					</span>
				</p>
			)}
		</>
	);
}
