import { expect, test } from "vitest";

import { recentOpenableRuns } from "./executions";
import type { ExecutionSummary } from "./history-types";

const summary = (
	executionId: string,
	kind: ExecutionSummary["kind"],
	scored = 0,
	passed = 0,
): ExecutionSummary => ({
	execution_id: executionId,
	kind,
	status: "completed",
	question: executionId,
	knowledge_base_ids: [],
	strategies: [],
	index_ids: [],
	run_count: 1,
	scored_count: scored,
	passed_count: passed,
	created_at: "2026-01-01T00:00:00Z",
});

test("keeps the six newest runs the result views can open", () => {
	const summaries = [
		summary("evaluation", "evaluation"),
		...Array.from({ length: 8 }, (_, index) =>
			summary(`run-${index}`, "batch"),
		),
	];
	const recent = recentOpenableRuns(summaries);
	expect(recent).toHaveLength(6);
	expect(recent[0].execution_id).toBe("run-0");
});
