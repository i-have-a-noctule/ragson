import { expect, test } from "vitest";
import type { components } from "@/shared/api/schema.gen";

import {
	architecturesSignal,
	connectionsHealth,
	connectionsSignal,
	evalsSignal,
	experimentsSignal,
	knowledgeBasesSignal,
	mcpHealth,
	mcpSignal,
	runningJobsOf,
	testsetsSignal,
} from "./console-signals";

test("experiments show running work before queued work and totals", () => {
	expect(experimentsSignal(["running", "pending", "completed"])).toEqual({
		line: "1 running",
		level: "busy",
		count: "3",
		attention: true,
	});
	expect(experimentsSignal(["pending", "completed"]).line).toBe("1 queued");
	expect(experimentsSignal(["completed", "completed"])).toEqual({
		line: "2 experiments",
		level: "ok",
		count: "2",
		attention: false,
	});
	expect(experimentsSignal([]).level).toBe("idle");
});

test("failed experiments raise an alert above running work", () => {
	expect(
		experimentsSignal(["running", "failed", "failed", "completed"]),
	).toEqual({
		line: "2 failed",
		level: "alert",
		count: "4",
		attention: true,
	});
});

test("knowledge bases rank ingestion errors above pending indexes", () => {
	const ready = {
		ingested: true,
		last_ingestion_error: null,
		origin: "uploaded" as const,
	};
	const pending = { ...ready, ingested: false };
	const broken = { ...ready, last_ingestion_error: "boom" };
	const benchmark = { ...pending, origin: "benchmark" as const };
	expect(knowledgeBasesSignal([ready, pending, broken]).level).toBe("alert");
	expect(knowledgeBasesSignal([ready, pending])).toEqual({
		line: "1 not indexed",
		level: "idle",
		count: "2",
		attention: true,
	});
	expect(knowledgeBasesSignal([ready, ready]).line).toBe("2 ready");
	expect(knowledgeBasesSignal([ready, benchmark]).line).toBe("1 ready");
	expect(knowledgeBasesSignal([]).level).toBe("idle");
});

test("testsets count the test sets and show their cases in the line", () => {
	expect(testsetsSignal([{ case_count: 1 }]).line).toBe("1 case");
	expect(testsetsSignal([{ case_count: 4 }, { case_count: 6 }])).toEqual({
		line: "10 cases",
		level: "ok",
		count: "2",
		attention: false,
	});
	expect(testsetsSignal([]).level).toBe("idle");
});

test("architectures count the catalog", () => {
	expect(architecturesSignal(7)).toEqual({
		line: "7 architectures",
		level: "ok",
		count: "7",
		attention: false,
	});
});

test("connections alert on failing or degraded states", () => {
	expect(connectionsSignal(["ok", "failing", "degraded"])).toEqual({
		line: "1 failing",
		level: "alert",
		count: "1/3",
		attention: true,
	});
	expect(connectionsSignal(["ok", "degraded"]).line).toBe("1 partly working");
	expect(connectionsSignal(["ok", "unverified"])).toEqual({
		line: "1 of 2 working",
		level: "ok",
		count: "1/2",
		attention: false,
	});
	expect(connectionsSignal([]).level).toBe("idle");
	expect(connectionsHealth(["ok", "failing"])).toEqual({
		healthy: 1,
		total: 2,
		level: "alert",
	});
});

test("empty sections keep their description", () => {
	const emptySignals = [
		experimentsSignal([]),
		knowledgeBasesSignal([]),
		testsetsSignal([]),
		connectionsSignal([]),
	];
	for (const signal of emptySignals) {
		expect(signal).toMatchObject({ count: "0", attention: false });
	}
});

test("an unreachable MCP server is an alert in the rail and the top bar", () => {
	const summary = {
		serverState: "unreachable",
		activeHosts: 0,
		knownHosts: 2,
	} as const;

	expect(mcpSignal(summary)).toMatchObject({ level: "alert", attention: true });
	expect(mcpHealth(summary, 15)).toEqual({
		label: "MCP",
		detail: "MCP server unreachable",
		level: "alert",
	});
});

test("the MCP LED counts the active agents and stays hollow without one", () => {
	const active = {
		serverState: "running",
		activeHosts: 2,
		knownHosts: 3,
	} as const;
	const quiet = {
		serverState: "running",
		activeHosts: 0,
		knownHosts: 3,
	} as const;

	expect(mcpSignal(active)).toMatchObject({ line: "2 active", count: "3" });
	expect(mcpHealth(active, 15)).toMatchObject({ label: "MCP 2", level: "ok" });
	expect(mcpSignal(quiet)).toMatchObject({
		line: "3 seen, none active",
		level: "idle",
		count: "3",
	});
	expect(
		mcpSignal({ serverState: "running", activeHosts: 0, knownHosts: 0 }),
	).toMatchObject({ line: "No agent connected", count: "0" });
	expect(mcpHealth(quiet, 15).detail).toBe(
		"MCP server running, no agent in the last 15 min",
	);
});

test("the evals line counts the metrics of the user, and the count holds every metric", () => {
	expect(
		evalsSignal(
			[{ source: "built_in" }, { source: "built_in" }, { source: "saved" }],
			25,
		),
	).toEqual({
		line: "1 written by you",
		level: "ok",
		count: "28",
		attention: false,
	});
	expect(evalsSignal([{ source: "built_in" }], 25).level).toBe("idle");
});

const experimentSummary = (
	experimentId: string,
	status: components["schemas"]["ExperimentSummary"]["status"],
): components["schemas"]["ExperimentSummary"] => ({
	contender_names: [],
	created_at: "2026-12-14T10:00:00Z",
	experiment_id: experimentId,
	name: `Experiment ${experimentId}`,
	status,
	strategies: ["simple"],
	testset_id: "testset",
});

const generation = (
	generationId: string,
	status: components["schemas"]["TestsetGeneration"]["status"],
): components["schemas"]["TestsetGeneration"] => ({
	generation_id: generationId,
	knowledge_base_id: "handbook",
	knowledge_base_name: "Handbook",
	depth: "balanced",
	case_count: 30,
	status,
	language_model: { connection_id: "c", model: "m" },
	cases_kept: 0,
	cases_dropped: 0,
	usage: {
		prompt_tokens: 0,
		completion_tokens: 0,
		cached_prompt_tokens: 0,
		calls: 0,
	},
	started_at: "2026-12-14T10:00:00Z",
});

test("running now lists the running experiments, then the test sets being written", () => {
	expect(
		runningJobsOf(
			[
				experimentSummary("done", "completed"),
				experimentSummary("live", "running"),
			],
			[
				generation("queued", "pending"),
				generation("writing", "running"),
				generation("stopped", "cancelled"),
			],
		),
	).toEqual([
		{ kind: "experiment", id: "live", name: "Experiment live" },
		{ kind: "generation", id: "queued", name: "Test set · Handbook" },
		{ kind: "generation", id: "writing", name: "Test set · Handbook" },
	]);
});
