import { expect, test } from "vitest";

import { ApiError } from "@/shared/api/errors";
import {
	countLabel,
	isUnreadableRunError,
	questionRuns,
	recentOpenableRuns,
	runVerdict,
} from "./executions";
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

test("question runs leave out experiments", () => {
	const runs = questionRuns([
		summary("evaluation", "evaluation"),
		summary("single", "single"),
		summary("batch", "batch"),
	]);
	expect(runs.map((run) => run.execution_id)).toEqual(["single", "batch"]);
});

test("the verdict counts passed answers and marks a run where none pass", () => {
	expect(runVerdict(summary("none", "batch"))).toBeNull();
	expect(runVerdict(summary("all", "batch", 7, 7))).toEqual({
		label: "7 of 7 passed",
		allFailed: false,
	});
	expect(runVerdict(summary("zero", "batch", 1, 0))).toEqual({
		label: "0 of 1 passed",
		allFailed: true,
	});
});

test("count labels use the singular for one", () => {
	expect(countLabel(1, "run")).toBe("1 run");
	expect(countLabel(3, "run")).toBe("3 runs");
});

test("only a 410 answer marks a run saved in an old format", () => {
	expect(isUnreadableRunError(new ApiError("gone", 410))).toBe(true);
	expect(isUnreadableRunError(new ApiError("missing", 404))).toBe(false);
	expect(isUnreadableRunError(new Error("other"))).toBe(false);
});
