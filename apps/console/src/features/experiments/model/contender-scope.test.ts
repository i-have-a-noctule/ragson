import { expect, test } from "vitest";
import {
	scopeChangeCount,
	scopeDraftOf,
	scopeFilterOf,
	scopeLabel,
	scopeNamePart,
	WHOLE_INDEX,
	withToggledValue,
} from "./contender-scope";

test("an empty scope sends no filter and reads as the whole index", () => {
	expect(scopeFilterOf(WHOLE_INDEX)).toBeNull();
	expect(scopeLabel(WHOLE_INDEX)).toBe("Whole index");
	expect(scopeNamePart(WHOLE_INDEX)).toBeNull();
	expect(scopeDraftOf(null)).toEqual(WHOLE_INDEX);
});

test("a scope sends every field and reads back the same", () => {
	const scope = {
		...withToggledValue(WHOLE_INDEX, "rootFolders", "policies"),
		excludeStale: true,
	};
	const filter = scopeFilterOf(scope);

	expect(filter).toEqual({
		root_folders: ["policies"],
		concept_types: [],
		tags: [],
		statuses: [],
		trust_tiers: [],
		exclude_stale: true,
	});
	expect(scopeDraftOf(filter)).toEqual(scope);
	expect(scopeChangeCount(scope)).toBe(2);
	expect(scopeLabel(scope)).toBe("Root folders: policies · Fresh only");
	expect(scopeNamePart(scope)).toBe("Scope of 2");
});

test("a scope names a contender by its one limited field", () => {
	expect(scopeNamePart({ ...WHOLE_INDEX, excludeStale: true })).toBe(
		"Fresh only",
	);
	expect(scopeNamePart({ ...WHOLE_INDEX, tags: ["refunds", "billing"] })).toBe(
		"refunds, billing",
	);
	const toggledTwice = withToggledValue(
		withToggledValue(WHOLE_INDEX, "tags", "refunds"),
		"tags",
		"refunds",
	);
	expect(toggledTwice.tags).toEqual([]);
});
