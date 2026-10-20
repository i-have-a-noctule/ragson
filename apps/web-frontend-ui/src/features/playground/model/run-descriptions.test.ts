import { expect, test } from "vitest";
import type {
	CandidateRow,
	Run,
	RunView,
	StrategyRun,
} from "./playground-types";
import {
	characterCount,
	describePassageText,
	describeRailRun,
	describeRunButton,
	describeRunStatus,
	describeWarmUp,
	totalChunksOf,
	workspaceViewOf,
} from "./run-descriptions";

const view = (runs: StrategyRun[]): RunView => ({
	query: "Q",
	strategies: ["simple", "hybrid_bm25"],
	indexIds: ["default"],
	indexDescriptions: {},
	settingsLine: "",
	snapshot: {
		job_id: "job",
		status: "running",
		strategies: ["simple", "hybrid_bm25"],
		index_ids: ["default"],
		runs,
		created_at: "2026-01-01T00:00:00Z",
		embedding_warm_up_ms: 1200,
	},
	fatalError: null,
});

const strategyRun = (
	strategy: StrategyRun["strategy"],
	status: StrategyRun["status"],
): StrategyRun => ({ strategy, index_id: "default", status });

test("describes a running and a finished comparison", () => {
	const runs = [
		strategyRun("simple", "done"),
		strategyRun("hybrid_bm25", "failed"),
	];
	const running: Run = {
		jobId: "job",
		view: view(runs),
		startedAtMs: 0,
		finishedAtMs: null,
		savedAt: null,
	};
	expect(describeRunStatus(running, 4000)).toBe(
		"2 of 2 done · 4 s elapsed · 1 failed",
	);
	expect(describeRunStatus({ ...running, finishedAtMs: 2000 }, 9000)).toBe(
		"Finished 1 of 2 in 2 s · 1 failed",
	);
});

test("labels the run button, the rail and the warm-up note", () => {
	expect(describeRunButton(false, 1)).toBe("Run 1 pipeline");
	expect(describeRunButton(false, 6)).toBe("Run 6 pipelines");
	expect(describeRunButton(true, 6)).toBe("Running");
	expect(describeRailRun(undefined)).toBe("not in this run");
	expect(describeRailRun(strategyRun("simple", "pending"))).toBe("queued");
	expect(describeWarmUp(view([]))).toMatch(/1,200 ms/);
	expect(workspaceViewOf("pipelines")).toBe("pipelines");
	expect(workspaceViewOf("unknown")).toBe("overview");
});

test("counts characters by code point and notes a cut passage", () => {
	expect(characterCount("🔎ab")).toBe(3);
	const row = (contextRank: number | null, text: string): CandidateRow => ({
		chunk: {
			chunk_id: "c",
			knowledge_base_id: "docs",
			concept_path: "a.md",
			ordinal: 0,
			text,
			content_hash: "h",
			score: 1,
			concept: {
				is_stale: false,
				source_ids: [],
				status: "stable",
				tags: [],
				trust_tier: "unverified",
			},
			signals: { ranking_fallback: false },
		},
		contextRank,
		lastStageIndex: 0,
		bestRankInLastStage: 1,
		cutAt: "",
	});
	expect(describePassageText(row(null, "abc"), true)).toBe("Text preview");
	expect(describePassageText(row(1, "x".repeat(2000)), true)).toBe(
		"Text, 2,000 characters, the model saw the first 1,500",
	);
	expect(
		totalChunksOf({
			indexId: "default",
			description: "",
			chunksByKnowledgeBase: new Map([
				["docs", 3],
				["wiki", 4],
			]),
		}),
	).toBe(7);
});
