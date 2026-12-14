import { expect, test } from "vitest";

import type { ParameterSpec } from "@/features/strategies";
import {
	canTurnOnTechnique,
	changedEnrichmentSettingCount,
	enabledTechniques,
	enrichmentSettingOf,
	supportedEnrichment,
	usesEnrichmentModel,
	withEnrichmentSetting,
	withTechnique,
} from "./query-enrichment-draft";

const maximumTerms: ParameterSpec = {
	name: "maximum_terms",
	title: "Related terms",
	description: "",
	type: "integer",
	default: 4,
	minimum: 1,
	maximum: 10,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-6",
	sources: [],
	options: [],
};

test("a toggle turns a technique on with no changed setting, and off again", () => {
	const on = withTechnique({}, "expansion", true);

	expect(on).toEqual({ expansion: {} });
	expect(withTechnique(on, "expansion", false)).toEqual({});
});

test("a setting back at its default is dropped", () => {
	const changed = withEnrichmentSetting(
		{ expansion: {} },
		"expansion",
		maximumTerms,
		6,
	);

	expect(changed).toEqual({ expansion: { maximum_terms: 6 } });
	expect(enrichmentSettingOf(changed, "expansion", maximumTerms)).toBe(6);
	expect(withEnrichmentSetting(changed, "expansion", maximumTerms, 4)).toEqual({
		expansion: {},
	});
});

test("the techniques keep the fixed order, and only routing needs no enrichment model", () => {
	const enrichment = { expansion: {}, routing: {} };

	expect(enabledTechniques(enrichment)).toEqual(["routing", "expansion"]);
	expect(usesEnrichmentModel(enrichment)).toBe(true);
	expect(usesEnrichmentModel({ routing: {} })).toBe(false);
	expect(
		changedEnrichmentSettingCount({ expansion: { maximum_terms: 6 } }),
	).toBe(2);
});

test("an architecture keeps only the techniques it supports", () => {
	expect(
		supportedEnrichment({ routing: {}, rewriting: {} }, ["rewriting"]),
	).toEqual({ rewriting: {} });
});

test("the explainer turns on only a supported, available technique that is off", () => {
	expect(canTurnOnTechnique({}, "rewriting", ["rewriting"], true)).toBe(true);
	expect(
		canTurnOnTechnique({ rewriting: {} }, "rewriting", ["rewriting"], true),
	).toBe(false);
	expect(canTurnOnTechnique({}, "routing", ["rewriting"], true)).toBe(false);
	expect(canTurnOnTechnique({}, "rewriting", ["rewriting"], false)).toBe(false);
});
