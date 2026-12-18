import { expect, test } from "vitest";
import { parseAgentActivity } from "./agent-activity";

const SNAPSHOT = {
	agents: [
		{
			client_name: "claude-code",
			client_version: "2.1.4",
			calls: [
				{
					call_id: "c1",
					tool: "build_index",
					state: "waiting",
					started_at: "2026-12-17T10:00:00Z",
					ended_at: null,
					records: [
						{ kind: "knowledge_base", record_id: "docs", name: "Support docs" },
					],
					progress: { done: 3, total: 8, step: "embedding" },
					error: null,
					waited_on_job: true,
					checked_running_job: false,
				},
			],
		},
	],
	sent_at: "2026-12-17T10:00:05Z",
};

test("a snapshot of the stream parses", () => {
	expect(parseAgentActivity(JSON.stringify(SNAPSHOT))).toEqual(SNAPSHOT);
});

test("a malformed message is dropped", () => {
	expect(parseAgentActivity("{not json")).toBeNull();
	expect(parseAgentActivity(JSON.stringify({ agents: "none" }))).toBeNull();
});
