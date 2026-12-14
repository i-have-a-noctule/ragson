import { expect, test } from "vitest";

import {
	DECOMPOSITION_SAMPLE,
	distanceBetween,
	expandedQueryOf,
	HYPOTHETICAL_ANSWER_SAMPLE,
	ROUTING_SAMPLE,
	routedFolders,
} from "./enrichment-explainer-sample";

test("the route keeps the likeliest folders above the minimum, up to the maximum", () => {
	expect(
		routedFolders(
			ROUTING_SAMPLE.folders,
			ROUTING_SAMPLE.minimumProbability,
			ROUTING_SAMPLE.maximumFolders,
		),
	).toEqual(["policies", "finance"]);
	expect(routedFolders(ROUTING_SAMPLE.folders, 0.95, 2)).toEqual([]);
});

test("the fused list holds every passage the sub-questions found, once", () => {
	const found = new Set(
		DECOMPOSITION_SAMPLE.subQuestions.flatMap((entry) => entry.passages),
	);

	expect(new Set(DECOMPOSITION_SAMPLE.fused)).toEqual(found);
	expect(DECOMPOSITION_SAMPLE.fused).toHaveLength(found.size);
});

test("the expanded query is the query followed by its terms", () => {
	expect(expandedQueryOf("parental leave", ["family leave"])).toBe(
		"parental leave family leave",
	);
});

test("the hypothetical answer lands nearer the passage than the question", () => {
	const { passage, questionPoint, answerPoint } = HYPOTHETICAL_ANSWER_SAMPLE;

	expect(distanceBetween(answerPoint, passage)).toBeLessThan(
		distanceBetween(questionPoint, passage),
	);
});
