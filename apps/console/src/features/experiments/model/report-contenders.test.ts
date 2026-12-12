import { expect, test } from "vitest";
import type { Contender } from "./experiment-types";
import { rowsWithContenders } from "./report-contenders";

const contender = (contenderId: string): Contender => ({
	contender_id: contenderId,
	name: contenderId,
	strategy: "simple",
	index_id: "default",
	parameters: {} as Contender["parameters"],
	query_enrichment: {},
	provider_selections: {},
	providers_used: [],
});

test("each report row gets its contender, and a row without one is left out", () => {
	const rows = rowsWithContenders(
		[{ contender_id: "b" }, { contender_id: "gone" }, { contender_id: "a" }],
		[contender("a"), contender("b")],
	);

	expect(rows.map((row) => [row.contender_id, row.contender.name])).toEqual([
		["b", "b"],
		["a", "a"],
	]);
});
