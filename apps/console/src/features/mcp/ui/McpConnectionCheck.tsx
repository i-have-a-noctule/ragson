import { useNow } from "@/shared/hooks/useNow";
import { formatDateTime } from "@/shared/lib/format";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { TEST_PROMPT } from "../model/example-prompts";
import {
	HOST_CONNECTION_LABELS,
	type HostConnection,
} from "../model/host-connection";
import { formatTimeAgo } from "../model/time-ago";

const CLOCK_TICK_MS = 30_000;

type ConnectionLedLevel = "ok" | "busy" | "idle";

function ledLevelOf(
	state: HostConnection["state"],
	lastCallAt: string | null,
): ConnectionLedLevel {
	if (lastCallAt === null) return "busy";
	return state === "active" ? "ok" : "idle";
}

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
			<p className="mcp-connection-state">
				<span
					className="signal-led"
					data-level={ledLevelOf(state, lastCallAt)}
					aria-hidden="true"
				/>
				<span aria-live="polite">
					{lastCallAt === null
						? `Waiting for ${host.label}`
						: `${HOST_CONNECTION_LABELS[state]}.`}
				</span>
				{lastCallAt !== null && (
					<span>
						Last call{" "}
						<time dateTime={lastCallAt} title={formatDateTime(lastCallAt)}>
							{formatTimeAgo(lastCallAt, now)}
						</time>
						{latestClient?.client_version &&
							`, version ${latestClient.client_version}`}
					</span>
				)}
			</p>
		</>
	);
}
