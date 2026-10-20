import { expect, test } from "vitest";

import {
	evaluationFindings,
	formatPrecisePercent,
	gateStatusOf,
	metricOf,
} from "./answer-evaluation";
import type { AnswerEvaluation, StrategyRun } from "./playground-types";

const evaluation: AnswerEvaluation = {
	passed: false,
	gates: [
		{ name: "unsupported_figures", status: "failed", detail: "1 figure" },
		{ name: "hallucination_detector", status: "failed", detail: "12% flagged" },
		{ name: "retrieval_answer_mismatch", status: "passed", detail: "" },
	],
	unsupported_figures: ["Poland", "Poland"],
	flagged_spans: [{ text: " 26 days ", start: 10, end: 19, confidence: 0.9 }],
	evaluation_errors: ["detector timed out", "detector timed out"],
	reference_free_metrics: {
		citations_outside_context_count: 2,
		over_refusal: 0,
		tool_call_count: 3,
		duplicate_search_count: 1,
		evidence_path_score: 0.5,
	},
};

const run = (strategy: StrategyRun["strategy"]): StrategyRun => ({
	strategy,
	index_id: "default",
	status: "done",
});

test("lists each finding once with a stable key", () => {
	const findings = evaluationFindings(run("simple"), evaluation);
	expect(findings.map((finding) => finding.key)).toEqual([
		"unsupported-figures",
		"flagged-spans",
		"gate-hallucination_detector",
		"outside-citations",
		"evaluation-error-detector timed out",
	]);
	expect(findings[0]).toEqual({
		key: "unsupported-figures",
		kind: "figures",
		figures: ["Poland"],
	});
	expect(findings[2]).toMatchObject({ text: "Detector failed: 12% flagged" });
});

test("adds the agent's tool use for the agentic architecture", () => {
	const findings = evaluationFindings(run("agentic"), evaluation);
	expect(findings.at(-1)).toEqual({
		key: "agent",
		kind: "text",
		text: "Agent made 3 tool calls, repeated 1 searches and opened 50.0% of the documents it cited.",
	});
});

test("reads gates and metrics with defaults", () => {
	expect(gateStatusOf(evaluation, "retrieval_answer_mismatch")).toBe("passed");
	expect(
		gateStatusOf({ ...evaluation, gates: [] }, "unsupported_figures"),
	).toBe("not_evaluated");
	expect(metricOf(evaluation, "sentence_support")).toBeNull();
	expect(formatPrecisePercent(0.1234)).toBe("12.3%");
});
