import { expect, test } from "vitest";
import type { AgentActivity, AgentCall } from "./agent-activity";
import {
	agentViewsOf,
	foldedActions,
	formatWorkTime,
	jobProgressOf,
	newestAction,
	PILL_LINGER_MS,
	pillHeadline,
} from "./agent-activity-view";

const STARTED_AT = Date.parse("2026-12-17T10:00:00Z");
const RERANK = {
	kind: "experiment" as const,
	record_id: "e1",
	name: "Rerank vs hybrid",
};

const callOf = (overrides: Partial<AgentCall>): AgentCall => ({
	call_id: "c1",
	tool: "get_experiment",
	state: "done",
	started_at: new Date(STARTED_AT).toISOString(),
	ended_at: new Date(STARTED_AT).toISOString(),
	records: [RERANK],
	progress: null,
	error: null,
	waited_on_job: false,
	...overrides,
});

const activityOf = (
	...agents: [clientName: string, calls: AgentCall[]][]
): AgentActivity => ({
	agents: agents.map(([clientName, calls]) => ({
		client_name: clientName,
		client_version: null,
		calls,
	})),
	sent_at: new Date(STARTED_AT).toISOString(),
});

test("repeated checks of one job read as one wait with their count", () => {
	const checks = ["c1", "c2", "c3"].map((callId) =>
		callOf({ call_id: callId }),
	);

	const [wait] = foldedActions(checks);

	expect(wait.sentence).toBe("Waiting for the results of Rerank vs hybrid");
	expect(wait.checks).toBe(3);
	expect(wait.key).toBe("c1");
});

test("a single check and a check of another job stay apart", () => {
	const actions = foldedActions([
		callOf({ call_id: "c1" }),
		callOf({
			call_id: "c2",
			records: [{ ...RERANK, record_id: "e2", name: "Sweep" }],
		}),
	]);

	expect(actions.map((action) => action.sentence)).toEqual([
		"Read the experiment Rerank vs hybrid",
		"Read the experiment Sweep",
	]);
});

test("an agent stays two minutes after its last call ended, then hides", () => {
	const activity = activityOf(["claude-code", [callOf({})]]);

	expect(agentViewsOf(activity, STARTED_AT + PILL_LINGER_MS)).toHaveLength(1);
	expect(agentViewsOf(activity, STARTED_AT + PILL_LINGER_MS + 1)).toEqual([]);
	expect(agentViewsOf(null, STARTED_AT)).toEqual([]);
});

test("the headline names one working agent, counts several, and says when they finished", () => {
	const working = callOf({ state: "running", ended_at: null });
	const now = STARTED_AT;

	expect(
		pillHeadline(agentViewsOf(activityOf(["claude-code", [working]]), now)),
	).toBe("Claude Code is working");
	expect(
		pillHeadline(
			agentViewsOf(
				activityOf(["claude-code", [working]], ["codex", [working]]),
				now,
			),
		),
	).toBe("2 agents working");
	expect(
		pillHeadline(agentViewsOf(activityOf(["cline", [callOf({})]]), now)),
	).toBe("cline finished");
});

test("the pill names the newest open action before a newer ended one", () => {
	const agents = agentViewsOf(
		activityOf([
			"claude-code",
			[
				callOf({ call_id: "open", state: "running", ended_at: null }),
				callOf({
					call_id: "later",
					tool: "get_status",
					started_at: new Date(STARTED_AT + 1000).toISOString(),
				}),
			],
		]),
		STARTED_AT,
	);

	expect(newestAction(agents)?.key).toBe("open");
});

test("a work time reads in seconds, minutes, then hours", () => {
	expect(formatWorkTime(42_000)).toBe("42 s");
	expect(formatWorkTime(180_000)).toBe("3 min");
	expect(formatWorkTime(3_900_000)).toBe("1 h 5 min");
});

test("a job progress reads its step, then its counts", () => {
	expect(jobProgressOf({ done: 3, total: 8, step: "embedding_batch" })).toEqual(
		{
			percent: 37.5,
			caption: "embedding batch · 3 / 8",
		},
	);
	expect(jobProgressOf({ done: 0, total: null, step: null })).toEqual({
		percent: null,
		caption: "Working",
	});
});
