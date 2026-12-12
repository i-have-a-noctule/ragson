import { expect, test } from "vitest";
import type {
	ParameterSpec,
	PipelineStage,
	StrategyParameterCatalog,
} from "@/features/strategies";
import { newContender, withEnrichment } from "./contender-draft";
import { contenderLayout, describeAdvanced } from "./contender-layout";

const spec = (name: string): ParameterSpec => ({
	name,
	title: name,
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 50,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-8",
	sources: [],
	options: [],
});

const stage = (
	id: string,
	kind: PipelineStage["kind"],
	parameterNames: string[],
): PipelineStage => ({
	id,
	label: id,
	kind,
	model_call: null,
	parameter_names: parameterNames,
});

const CATALOG: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	parameters: ["top_k", "retriever_candidate_count", "added_by_backend"].map(
		spec,
	),
	available: true,
	unavailable_reason: null,
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	enrichment_techniques: ["rewriting", "expansion"],
	pipeline: [
		[stage("vector", "retrieval", ["retriever_candidate_count"])],
		[stage("answer", "model", ["top_k"])],
	],
};
const contender = newContender([], "hybrid_bm25", CATALOG);
const namesOf = (specs: readonly ParameterSpec[]) =>
	specs.map((parameter) => parameter.name);

test("every control has one place, and a parameter the console does not know is advanced", () => {
	const layout = contenderLayout(contender, CATALOG);

	expect(namesOf(layout.basicParameters)).toEqual(["top_k"]);
	expect(namesOf(layout.advancedParameters)).toEqual([
		"retriever_candidate_count",
		"added_by_backend",
	]);
	expect(layout.advancedColumns.flatMap((column) => column.settings)).toEqual([
		"queryEnrichment",
	]);
});

test("every stage stays in the pipeline, and one with only basic settings says so", () => {
	const withoutUnknown = {
		...CATALOG,
		parameters: CATALOG.parameters.slice(0, 2),
	};
	const { advancedColumns } = contenderLayout(contender, withoutUnknown);

	expect(
		advancedColumns.map((column) => [column.stages[0]?.id, column.isSetAbove]),
	).toEqual([
		["query_enrichment", false],
		["vector", false],
		["answer", true],
	]);
});

test("the toggle counts the advanced settings and the changed ones", () => {
	const changed = withEnrichment(
		{ ...contender, parameters: { top_k: 8, retriever_candidate_count: 20 } },
		{ rewriting: {} },
	);

	expect(describeAdvanced(contenderLayout(changed, CATALOG))).toBe(
		"Advanced: 4 settings, 2 changed",
	);
	expect(describeAdvanced(contenderLayout(contender, CATALOG))).toBe(
		"Advanced: 4 settings",
	);
});
