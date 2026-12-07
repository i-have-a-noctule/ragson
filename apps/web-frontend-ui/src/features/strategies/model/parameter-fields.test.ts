import { expect, test } from "vitest";

import {
	changedValues,
	describeBounds,
	draftsFor,
	fieldErrors,
	formatParameterValue,
	readField,
	readFields,
} from "./parameter-fields";
import type { ParameterSpec, StrategyParameterCatalog } from "./strategy-types";

const candidateCount: ParameterSpec = {
	name: "candidate_count",
	title: "Candidate count",
	description: "",
	type: "integer",
	default: 20,
	minimum: 1,
	maximum: 100,
	exclusive_minimum: null,
	at_least_parameter: "top_k",
	recommended_range: "20-50",
	sources: [],
	options: [],
};

const topK: ParameterSpec = {
	...candidateCount,
	name: "top_k",
	title: "Top K",
	default: 5,
	at_least_parameter: null,
};

const decay: ParameterSpec = {
	...topK,
	name: "decay",
	title: "Decay",
	type: "number",
	default: 0.5,
	minimum: null,
	exclusive_minimum: 0,
	maximum: 1,
};

const answerStyle: ParameterSpec = {
	...topK,
	name: "answer_generator",
	title: "Answer style",
	type: "choice",
	default: "single_prompt",
	minimum: null,
	maximum: null,
	options: [
		{ value: "single_prompt", label: "Single prompt", description: "" },
		{ value: "cite_first", label: "Cite first", description: "" },
	],
};

const catalog: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	parameters: [topK, candidateCount, decay],
	available: true,
	unavailable_reason: null,
	label: "",
	short_label: "",
	description: "",
	pipeline: [],
};

test("describes inclusive and exclusive bounds", () => {
	expect(describeBounds(topK)).toBe("from 1 to 100");
	expect(describeBounds(decay)).toBe("above 0 to 1");
	expect(describeBounds({ ...topK, maximum: null })).toBe("");
});

test("formats values by type", () => {
	expect(formatParameterValue(topK, 5)).toBe("5");
	expect(formatParameterValue(decay, 0.333)).toBe("0.33");
	expect(formatParameterValue(topK, true)).toBe("on");
});

test("reads a typed field", () => {
	expect(readField(topK, "7")).toEqual({ ok: true, value: 7 });
	expect(readField(topK, "")).toEqual({
		ok: false,
		message: "Enter a whole number from 1 to 100.",
	});
	expect(readField(decay, "0")).toEqual({
		ok: false,
		message: "Enter a number above 0 to 1.",
	});
});

test("reports a field below the parameter it must reach", () => {
	const readings = readFields(catalog, {
		top_k: "30",
		candidate_count: "10",
		decay: "0.5",
	});
	expect(fieldErrors(catalog, readings)).toEqual({
		candidate_count: "Must be at least top k (30).",
	});
});

test("collects only values that differ from the default", () => {
	const drafts = draftsFor(catalog, { hybrid_bm25: { top_k: 8 } });
	expect(drafts).toEqual({ top_k: "8", candidate_count: "20", decay: "0.5" });
	expect(changedValues(catalog, readFields(catalog, drafts))).toEqual({
		top_k: 8,
	});
});

test("formats a choice with the label of its option", () => {
	expect(formatParameterValue(answerStyle, "cite_first")).toBe("Cite first");
	expect(formatParameterValue(answerStyle, "retired")).toBe("retired");
});

test("reads a choice only when the option is offered", () => {
	expect(readField(answerStyle, "cite_first")).toEqual({
		ok: true,
		value: "cite_first",
	});
	expect(readField(answerStyle, "retired").ok).toBe(false);
});
