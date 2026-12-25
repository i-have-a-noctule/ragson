import { expect, test } from "vitest";
import {
	type CompatibleModelRow,
	emptyModelRow,
	MODEL_USES,
	modelRowsOf,
	modelRowsProblem,
	settingsOfModelRows,
	withModelRows,
} from "./compatible-models";

const SAVED = {
	models: "glm-5.4, qwen3:8b",
	embedding_models: "bge-m3",
	rerank_models: "",
	model_prices: "glm-5.4: 1.4 / 4.4 / 0.2\nqwen3:8b: - / 0.6\nbge-m3: 0.1 / -",
};

const row = (
	modelId: string,
	changes: Partial<CompatibleModelRow["prices"]> = {},
	use: CompatibleModelRow["use"] = "llm",
): CompatibleModelRow => {
	const empty = emptyModelRow(crypto.randomUUID(), "llm");
	return { ...empty, modelId, use, prices: { ...empty.prices, ...changes } };
};

test("a saved connection opens as rows and writes the same settings", () => {
	const rows = modelRowsOf(SAVED, MODEL_USES);

	expect(rows.map(({ modelId, use }) => [modelId, use])).toEqual([
		["glm-5.4", "llm"],
		["qwen3:8b", "llm"],
		["bge-m3", "embedding"],
	]);
	expect(rows[1]?.prices).toEqual({
		input: "",
		output: "0.6",
		cacheRead: "",
		cacheWrite: "",
	});
	expect(settingsOfModelRows(rows)).toEqual(SAVED);
});

test("rows without edits keep the text of an older price format", () => {
	const settings = {
		api_base: "http://localhost:8000/v1",
		models: "b, a",
		model_prices: "a:1/2\nb:3/4",
	};

	expect(
		withModelRows(settings, modelRowsOf(settings, MODEL_USES), MODEL_USES),
	).toBe(settings);
	expect(withModelRows(settings, [row("a")], MODEL_USES)).toMatchObject({
		api_base: "http://localhost:8000/v1",
		models: "a",
		model_prices: "",
	});
});

test("a price whose id is in no list keeps its row and never joins the LLM list", () => {
	const rows = modelRowsOf(
		{ models: "", model_prices: "old: 1 / 2" },
		MODEL_USES,
	);

	expect(rows).toHaveLength(1);
	expect(rows[0]?.use).toBeNull();
	expect(modelRowsProblem(rows)).toBeNull();
	expect(settingsOfModelRows(rows)).toMatchObject({
		models: "",
		model_prices: "old: 1 / 2",
	});
});

test("a cache price after an empty one keeps its place, and blank rows are dropped", () => {
	expect(
		settingsOfModelRows([row(" a ", { input: "1", cacheWrite: "3" }), row("")]),
	).toMatchObject({ models: "a", model_prices: "a: 1 / - / - / 3" });
});

test.each([
	[[row("a"), row("", { input: "1" })], "Model 2 has a price but no model id"],
	[[row("a, b")], "holds a comma"],
	[[row("a", {}, null)], "Choose the type of a"],
	[[row("a"), row("a")], "a is in the list twice"],
	[
		[row("a", { input: "1" }), row("a", { input: "2" }, "embedding")],
		"a has two different prices",
	],
	[[row("a", { cacheRead: "0,2" })], "The cache read price of a"],
])("names the first problem of the rows", (rows, message) => {
	expect(modelRowsProblem(rows)?.message).toContain(message);
});

test("a problem names the cell to fix", () => {
	const invalid = row("a", { output: "2,20" });
	expect(modelRowsProblem([row("b"), invalid])).toMatchObject({
		rowId: invalid.rowId,
		field: "output",
	});
});

test("one id can serve two types with one price", () => {
	expect(
		modelRowsProblem([
			row("a", { input: "1" }),
			row("a", { input: "1" }, "embedding"),
		]),
	).toBeNull();
	expect(modelRowsProblem([row("")])).toBeNull();
});

test("a price cleared in one of two rows is a problem, because one id has one price", () => {
	expect(
		modelRowsProblem([row("a"), row("a", { input: "1" }, "embedding")]),
	).toMatchObject({ field: "input" });
});

test("a saved price in no list takes the only type, and stays unedited", () => {
	const settings = { model_prices: "old: 1 / 2" };
	const rows = modelRowsOf(settings, ["llm"]);
	expect(rows).toMatchObject([{ modelId: "old", use: "llm" }]);
	expect(withModelRows(settings, rows, ["llm"])).toBe(settings);
});
