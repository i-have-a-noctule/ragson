import { useEffect, useState } from "react";
import {
	type AgentActivity,
	parseAgentActivity,
} from "../model/agent-activity";

// Wire contract with the activity route of ragson_server/api/mcp/router.py.
const AGENT_ACTIVITY_EVENT_NAME = "activity";
const AGENT_ACTIVITY_PATH = "/api/mcp/activity/events";
// A stream that the server closed (a restart, a sign-out) opens again.
const REOPEN_DELAY_MS = 5000;

/**
 * The agents at work in Ragson, pushed by the server: each event is the whole snapshot, so a
 * reconnect needs no event id. Open it once per tab: each stream is one follower on the server.
 */
export function useAgentActivity(): AgentActivity | null {
	const [activity, setActivity] = useState<AgentActivity | null>(null);
	useEffect(() => {
		let source: EventSource | undefined;
		let reopenTimer: ReturnType<typeof setTimeout> | undefined;
		const open = () => {
			const opened = new EventSource(AGENT_ACTIVITY_PATH);
			source = opened;
			opened.addEventListener(AGENT_ACTIVITY_EVENT_NAME, (message) => {
				const snapshot = parseAgentActivity(message.data);
				if (snapshot) setActivity(snapshot);
			});
			opened.addEventListener("error", () => {
				if (opened.readyState === EventSource.CLOSED)
					reopenTimer = setTimeout(open, REOPEN_DELAY_MS);
			});
		};
		open();
		return () => {
			clearTimeout(reopenTimer);
			source?.close();
		};
	}, []);
	return activity;
}
