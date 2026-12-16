import { useNow } from "@/shared/hooks/useNow";
import { formatDateTime } from "@/shared/lib/format";
import type { McpClientStatus } from "../model/mcp-types";
import { formatTimeAgo } from "../model/time-ago";

const CLOCK_TICK_MS = 30_000;

/** What Ragson saved about one agent that called its MCP server. */
export function McpClientFacts({ client }: { client: McpClientStatus }) {
	const now = useNow(true, CLOCK_TICK_MS);
	return (
		<dl className="kv">
			<dt>Agent</dt>
			<dd className="mc-mono">{client.client_name}</dd>
			{client.client_version && (
				<>
					<dt>Version</dt>
					<dd className="mc-mono">{client.client_version}</dd>
				</>
			)}
			<dt>Last call</dt>
			<dd>
				<time
					dateTime={client.last_seen_at}
					title={formatDateTime(client.last_seen_at)}
				>
					{formatTimeAgo(client.last_seen_at, now)}
				</time>
			</dd>
			<dt>First call</dt>
			<dd>
				<time dateTime={client.first_seen_at}>
					{formatDateTime(client.first_seen_at)}
				</time>
			</dd>
		</dl>
	);
}
