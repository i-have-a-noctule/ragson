/**
 * An architecture that reads the files of the knowledge base, so it searches no index.
 *
 * Catches:
 * - a form that offers an index to a contender that never searches it
 * - a contender that keeps the index of its earlier architecture where no field shows it
 * - a result that names an index, a model or a store that the contender did not use
 */
import { expect, test } from "vitest";
import type { StrategyParameterCatalog } from "@/features/strategies";
import {
	changedSettingCount,
	contenderName,
	newContender,
	withStrategy,
} from "./contender-draft";
import { contenderLabelOf } from "./contender-labels";
import { contenderColumns } from "./contender-pipeline";
import type { StrategyScorecard } from "./experiment-types";

const simple: StrategyParameterCatalog = {
	strategy: "simple",
	label: "Simple",
	short_label: "Simple",
	description: "",
	parameters: [],
	pipeline: [
		[
			{
				id: "retrieve",
				label: "Retrieve",
				kind: "retrieval",
				model_call: null,
				parameter_names: [],
			},
		],
	],
	uses_index: true,
	available: true,
};
const justGrep: StrategyParameterCatalog = {
	...simple,
	strategy: "just_grep",
	label: "Just grep",
	short_label: "Just grep",
	uses_index: false,
};
const directory = new Map([
	[simple.strategy, simple],
	[justGrep.strategy, justGrep],
]);
const settingsOf = (catalog: StrategyParameterCatalog) =>
	contenderColumns(catalog).flatMap((column) => column.settings);
const searchedOwnIndex = {
	...newContender([], "simple", simple),
	indexId: "recursive-512",
	embeddingModel: { connection_id: "openai", model: "small" },
	vectorStore: { connectionId: "qdrant", name: "Qdrant" },
};
const scorecard: StrategyScorecard = {
	contender_id: "removed",
	strategy: "just_grep",
	index_id: "default",
	metrics: {},
	fallback_runs: 0,
};

test("only an architecture that searches an index offers one", () => {
	expect(settingsOf(simple)).toContain("index");
	expect(settingsOf(justGrep)).not.toContain("index");
	expect(settingsOf(justGrep)).toContain("languageModel");
});

test("a change to an architecture without an index drops the chosen index", () => {
	const changed = withStrategy(searchedOwnIndex, "just_grep", justGrep);

	expect(changed.indexId).toBe("default");
	expect(changed.embeddingModel).toBeNull();
	expect(changed.vectorStore).toBeNull();
	expect(changedSettingCount(changed)).toBe(0);
	expect(contenderName(changed, justGrep)).toBe("Just grep");
});

test("a result names an index only for the contender that searched one", () => {
	const labelOf = (strategy: "simple" | "just_grep") =>
		contenderLabelOf({ contenders: [] }, { ...scorecard, strategy }, directory);

	expect(labelOf("just_grep")).toBe("Just grep");
	expect(labelOf("simple")).toBe("Simple · Default index");
});
