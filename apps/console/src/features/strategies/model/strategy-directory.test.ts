import { expect, test } from "vitest";

import {
	EMPTY_STRATEGY_DIRECTORY,
	listedStrategyOf,
	strategyDirectoryOf,
	strategyLabelOf,
	strategyNamesOf,
	strategyShortLabelOf,
} from "./strategy-directory";
import type { StrategyParameterCatalog } from "./strategy-types";

const catalogOf = (
	strategy: StrategyParameterCatalog["strategy"],
	label: string,
): StrategyParameterCatalog => ({
	strategy,
	label,
	short_label: label.slice(0, 4),
	description: "",
	pipeline: [],
	parameters: [],
	available: true,
	unavailable_reason: null,
});

const directory = strategyDirectoryOf([
	catalogOf("knowledge_graph", "Knowledge graph"),
	catalogOf("simple", "Simple"),
]);

test("keeps the order of the catalog", () => {
	expect(strategyNamesOf(directory)).toEqual(["knowledge_graph", "simple"]);
});

test("names a strategy by its catalog label", () => {
	expect(strategyLabelOf(directory, "simple")).toBe("Simple");
	expect(strategyShortLabelOf(directory, "knowledge_graph")).toBe("Know");
});

test("falls back to the strategy id before the catalog loads", () => {
	expect(strategyLabelOf(EMPTY_STRATEGY_DIRECTORY, "agentic")).toBe("agentic");
});

test("finds only a strategy the catalog lists", () => {
	expect(listedStrategyOf(directory, "simple")).toBe("simple");
	expect(listedStrategyOf(directory, "agentic")).toBeUndefined();
});
