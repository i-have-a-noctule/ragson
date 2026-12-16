import { expect, test } from "vitest";
import {
	eventLine,
	type GenerationEvent,
	parseGenerationEvent,
} from "./generation-events";

const AT = "2026-12-14T14:02:11Z";

const event = (fields: Omit<GenerationEvent, "at">): GenerationEvent => ({
	at: AT,
	...fields,
});

test("each kind of event reads as one sentence", () => {
	expect(
		eventLine(
			event({
				kind: "planner_tool_call",
				tool_name: "read_concept",
				concept_path: "hr/parking.md",
			}),
		),
	).toBe("Planner read hr/parking.md");
	expect(
		eventLine(
			event({ kind: "plan_ready", case_count: 80, query_type_count: 6 }),
		),
	).toBe("Plan ready: 80 cases in 6 query types");
	expect(
		eventLine(
			event({
				kind: "batch_written",
				query_type: "multi_hop",
				kept: 4,
				dropped: 1,
			}),
		),
	).toBe("Batch of Multi-hop: 4 kept, 1 dropped");
	expect(
		eventLine(
			event({
				kind: "rate_limit_wait",
				wait_seconds: 30,
				attempt: 2,
				attempt_count: 4,
			}),
		),
	).toBe("Rate limit: waiting 30 s (2 of 4)");
	expect(eventLine(event({ kind: "saved", case_count: 1 }))).toBe(
		"Saved the test set with 1 case",
	);
});

test("a planner tool the console does not know still reads", () => {
	expect(
		eventLine(event({ kind: "planner_tool_call", tool_name: "new_tool" })),
	).toBe("Planner called new_tool");
});

test("a stream message is read only when it is a known event", () => {
	expect(
		parseGenerationEvent(
			JSON.stringify({ kind: "resumed", at: AT, tool_name: null }),
		)?.kind,
	).toBe("resumed");
	expect(
		parseGenerationEvent(JSON.stringify({ kind: "unknown", at: AT })),
	).toBe(null);
	expect(parseGenerationEvent("not json")).toBe(null);
});
