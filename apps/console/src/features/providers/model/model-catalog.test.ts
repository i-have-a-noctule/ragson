// Catches:
// - a free model that trains on the documents of the user and does not say it
import { describe, expect, it } from "vitest";
import { describeModelOption } from "./model-catalog";

const option = {
	model: "beam-contributor",
	capability: "llm",
	source: "live",
} as const;

describe("describeModelOption", () => {
	it("says which models train on the data of the user", () => {
		expect(describeModelOption({ ...option, trains_on_data: true })).toBe(
			"from the provider, trains on your data",
		);
		expect(describeModelOption({ ...option, trains_on_data: false })).toBe(
			"from the provider",
		);
	});
});
