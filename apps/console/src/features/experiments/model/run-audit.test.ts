import { describe, expect, it } from "vitest";
import type { AuditPassage, AuditStage } from "./experiment-types";
import {
	formatAmount,
	metroRows,
	runClock,
	stageFlow,
	stageLabel,
	usageFacts,
} from "./run-audit";

const QUESTION = "How long does a refund take?";

const stage = (overrides: Partial<AuditStage>): AuditStage => ({
	kind: "rerank",
	step: "rerank.cross_encoder",
	input_queries: [],
	search_queries: [],
	root_folders: [],
	facts: [],
	passages: [],
	dropped: [],
	cited_chunk_ids: [],
	...overrides,
});

const passage = (
	chunkId: string,
	rank: number,
	overrides: Partial<AuditPassage> = {},
): AuditPassage => ({
	chunk_id: chunkId,
	concept_path: `policies/${chunkId}.md`,
	rank,
	input_ranks: [],
	kept: true,
	text: chunkId,
	...overrides,
});

const hybridRun: AuditStage[] = [
	stage({
		kind: "query",
		step: "enrich.rewriting",
		latency_ms: 400,
		input_queries: [QUESTION],
		search_queries: ["refund duration"],
	}),
	stage({
		kind: "retrieve",
		step: "retrieve.vector",
		latency_ms: 40,
		parallel_group: 1,
		passages: [passage("refund", 1), passage("payments", 2)],
	}),
	stage({
		kind: "retrieve",
		step: "retrieve.bm25",
		latency_ms: 9,
		parallel_group: 1,
		passages: [passage("payments", 1), passage("blog", 2)],
	}),
	stage({
		kind: "fuse",
		step: "fuse.reciprocal_rank_fusion",
		latency_ms: 1,
		passages: [
			passage("payments", 1, {
				input_ranks: [
					{ step: "retrieve.vector", rank: 2 },
					{ step: "retrieve.bm25", rank: 1 },
				],
			}),
			passage("refund", 2, {
				input_ranks: [{ step: "retrieve.vector", rank: 1 }],
			}),
			passage("blog", 3, {
				kept: false,
				input_ranks: [{ step: "retrieve.bm25", rank: 2 }],
			}),
		],
	}),
	stage({
		kind: "rerank",
		latency_ms: 150,
		passages: [
			passage("refund", 1, { previous_rank: 2 }),
			passage("payments", 2, { previous_rank: 1, kept: false }),
		],
		dropped: [],
	}),
	stage({ kind: "prompt", step: "answer.generate" }),
	stage({
		kind: "answer",
		step: "answer.synthesize",
		latency_ms: 1800,
		cited_chunk_ids: ["refund"],
		model: "gpt-4.1",
		usage: {
			prompt_tokens: 1180,
			completion_tokens: 142,
			cached_prompt_tokens: 0,
			calls: 1,
			cost_usd: 0.0084,
		},
	}),
];

describe("stageLabel", () => {
	it("names enrichment techniques, searches and the queries of an enriched search", () => {
		expect(stageLabel(hybridRun[0])).toBe("Rewrite");
		expect(stageLabel(hybridRun[1])).toBe("Vector search");
		expect(
			stageLabel(stage({ kind: "retrieve", step: "retrieve.hybrid:1" })),
		).toBe("Hybrid search · query 2");
		expect(stageLabel(stage({ kind: "query", step: "query" }))).toBe("Query");
	});
});

describe("the steps of an entity graph search", () => {
	const linked = [
		{ text: "Acme was founded by Ana", score: 0.9, kept: true },
		{ text: "Acme sells tools", score: 0.6, kept: true },
	];
	const entityGraphRun: AuditStage[] = [
		stage({ kind: "query", step: "query", search_queries: [QUESTION] }),
		stage({ kind: "facts", step: "entity_graph.link_facts", facts: linked }),
		stage({
			kind: "facts",
			step: "entity_graph.filter_facts",
			facts: [linked[0], { ...linked[1], kept: false }],
		}),
		stage({
			kind: "graph",
			step: "entity_graph.rank",
			passages: [passage("acme", 1), passage("ana", 2, { kept: false })],
		}),
	];

	it("names each step, also for one query of an enriched search", () => {
		expect(entityGraphRun.slice(1).map(stageLabel)).toEqual([
			"Fact search",
			"Fact filter",
			"Graph rank",
		]);
		expect(
			stageLabel(stage({ kind: "facts", step: "entity_graph.link_facts:1" })),
		).toBe("Fact search · query 2");
	});

	it("shows the facts before and after the filter", () => {
		const flow = stageFlow(entityGraphRun, 2, QUESTION);

		expect(flow.input.map((item) => item.label)).toEqual(
			linked.map((fact) => fact.text),
		);
		expect(flow.output.map((item) => item.label)).toEqual([linked[0].text]);
		expect(flow.dropped.map((item) => item.label)).toEqual([linked[1].text]);
		expect(flow.droppedUnit).toBe("facts");
	});

	it("starts the graph rank at the kept facts", () => {
		const flow = stageFlow(entityGraphRun, 3, QUESTION);

		expect(flow.inputUnit).toBe("facts");
		expect(flow.input).toHaveLength(1);
		expect(flow.output.map((item) => item.id)).toEqual(["acme"]);
	});
});

describe("metroRows", () => {
	it("puts the stages of one parallel group on one row", () => {
		expect(metroRows(hybridRun)).toEqual([[0], [1, 2], [3], [4], [5], [6]]);
	});

	it("keeps two parallel groups that follow each other apart", () => {
		const rows = metroRows([
			stage({ kind: "retrieve", parallel_group: 1 }),
			stage({ kind: "retrieve", parallel_group: 2 }),
		]);
		expect(rows).toEqual([[0], [1]]);
	});
});

describe("runClock", () => {
	it("counts parallel searches once, by the slowest, and the share of model time", () => {
		const clock = runClock(hybridRun);

		expect(clock.totalMilliseconds).toBe(400 + 40 + 1 + 150 + 1800);
		expect(clock.segments[1].milliseconds).toBe(40);
		expect(clock.modelShare).toBeCloseTo(
			(400 + 1800) / clock.totalMilliseconds,
		);
	});
});

describe("stageFlow", () => {
	it("draws a thread from the question to the query a rewrite wrote", () => {
		const flow = stageFlow(hybridRun, 0, QUESTION);

		expect(flow.input.map((item) => item.label)).toEqual([QUESTION]);
		expect(flow.output.map((item) => item.label)).toEqual(["refund duration"]);
		expect(flow.threads).toEqual([
			expect.objectContaining({ from: 0, to: 0, kind: "derived" }),
		]);
	});

	it("lists the inputs of a fusion with their rank in each list", () => {
		const flow = stageFlow(hybridRun, 3, QUESTION);

		expect(flow.input.map((item) => [item.id, item.detail])).toEqual([
			["refund", "Vector search 1"],
			["payments", "Vector search 2 · BM25 search 1"],
			["blog", "BM25 search 2"],
		]);
		expect(flow.output.map((item) => item.id)).toEqual(["payments", "refund"]);
		expect(flow.dropped.map((item) => item.id)).toEqual(["blog"]);
		const kinds = Object.fromEntries(
			flow.threads.map((thread) => [thread.itemId, thread.kind]),
		);
		expect(kinds).toEqual({
			refund: "same",
			payments: "agreed",
			blog: "dropped",
		});
	});

	it("marks a rerank climb, and a passage below the cut as dropped", () => {
		const flow = stageFlow(hybridRun, 4, QUESTION);

		expect(flow.input.map((item) => item.id)).toEqual(["payments", "refund"]);
		expect(flow.threads).toEqual([
			expect.objectContaining({
				itemId: "payments",
				toDropped: true,
				kind: "dropped",
			}),
			expect.objectContaining({ itemId: "refund", from: 1, to: 0, kind: "up" }),
		]);
	});

	it("joins every passage sent to the model into the prompt", () => {
		const flow = stageFlow(hybridRun, 5, QUESTION);

		expect(flow.input.map((item) => item.id)).toEqual(["refund"]);
		expect(flow.output).toHaveLength(1);
		expect(flow.threads).toEqual([expect.objectContaining({ from: 0, to: 0 })]);
	});

	it("splits the evidence of an answer into cited and not cited", () => {
		const run = [
			...hybridRun.slice(0, 4),
			stage({
				kind: "select",
				step: "select.top_k",
				passages: [passage("refund", 1), passage("payments", 2)],
			}),
			hybridRun[6],
		];

		const flow = stageFlow(run, 5, QUESTION);

		expect(flow.output.map((item) => item.id)).toEqual(["refund"]);
		expect(flow.dropped.map((item) => [item.id, item.detail])).toEqual([
			["payments", "Not cited"],
		]);
	});
});

describe("usageFacts", () => {
	it("shows the model, the tokens and the cost of a stage", () => {
		expect(usageFacts(hybridRun[6])).toEqual({
			model: "gpt-4.1",
			tokens: "1,180 in · 142 out tokens",
			cost: "$0.0084",
		});
		expect(usageFacts(hybridRun[1])).toEqual({
			model: null,
			tokens: null,
			cost: null,
		});
	});
});

describe("formatAmount", () => {
	it("uses the singular for one", () => {
		expect(formatAmount(1, "queries")).toBe("1 query");
		expect(formatAmount(4, "queries")).toBe("4 queries");
	});
});
