import { describe, expect, it } from "vitest";
import type { AuditStage } from "./experiment-types";
import { auditStageViews, decidingStageKey, rankMove } from "./run-audit";

const stage = (overrides: Partial<AuditStage>): AuditStage => ({
	kind: "rerank",
	step: "rerank.cross_encoder",
	search_queries: [],
	root_folders: [],
	passages: [],
	dropped: [],
	...overrides,
});

describe("auditStageViews", () => {
	it("shows scores as percentages and the rank each passage had before", () => {
		const [view] = auditStageViews([
			stage({
				latency_ms: 84,
				passages: [
					{
						chunk_id: "refund",
						concept_path: "policies/refund.md",
						rank: 1,
						previous_rank: 4,
						score: 0.92,
						kept: true,
						text: "Refunds take ten days.",
					},
				],
			}),
		]);

		expect(view.label).toBe("Rerank");
		expect(view.latency).toBe("84 ms");
		expect(view.rows[0]).toMatchObject({ score: "92%", previousRank: 4 });
		expect(rankMove(view.rows[0])).toBe("up");
	});

	it("names the reason of every dropped passage", () => {
		const [view] = auditStageViews([
			stage({
				kind: "select",
				step: "select.context",
				dropped: [
					{
						chunk_id: "blog",
						concept_path: "blog/2021.md",
						reason: "below_minimum_score",
						score: 0.12,
					},
					{
						chunk_id: "faq",
						concept_path: "faq.md",
						reason: "judged_irrelevant",
						detail: "about payments, not refunds",
					},
				],
			}),
		]);

		expect(view.drops.map((drop) => drop.reason)).toEqual([
			"Below the minimum score",
			"Judged irrelevant",
		]);
		expect(view.drops[0].score).toBe("12%");
		expect(view.drops[1].detail).toBe("about payments, not refunds");
	});

	it("names a tool call by its tool and returns nothing for an empty audit", () => {
		const [view] = auditStageViews([
			stage({
				kind: "tool_call",
				step: "agent.tool:search",
				tool_arguments: { query: "refund days" },
			}),
		]);

		expect(view.label).toBe("Tool call · search");
		expect(view.toolArguments).toBe('{"query":"refund days"}');
		expect(auditStageViews([])).toEqual([]);
	});

	it("marks a passage that is new in its stage", () => {
		const [view] = auditStageViews([
			stage({
				passages: [
					{
						chunk_id: "a",
						concept_path: "a.md",
						rank: 1,
						kept: false,
						text: "",
					},
				],
			}),
		]);

		expect(rankMove(view.rows[0])).toBe("new");
	});
});

describe("decidingStageKey", () => {
	it("picks the last stage that ranks passages, never the prompt", () => {
		const passage = {
			chunk_id: "a",
			concept_path: "a.md",
			rank: 1,
			kept: true,
			text: "",
		};
		const views = auditStageViews([
			stage({ kind: "retrieve", step: "retrieve.vector", passages: [passage] }),
			stage({ kind: "rerank", passages: [passage] }),
			stage({ kind: "prompt", step: "answer.generate" }),
		]);

		expect(decidingStageKey(views)).toBe(views[1].key);
		expect(decidingStageKey([])).toBeNull();
	});
});
