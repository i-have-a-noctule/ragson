import { expect, test } from "vitest";
import { batchFailureMessage } from "./batch-delete";

const names: Record<string, string> = { a: "Policies", b: "Handbook" };
const nameOf = (id: string) => names[id] ?? id;

test("says nothing when every item was deleted", () => {
	expect(batchFailureMessage({ deleted: ["a"], failures: [] }, nameOf)).toBe(
		null,
	);
});

test("names each item that stayed, with its reason", () => {
	expect(
		batchFailureMessage(
			{
				deleted: ["a"],
				failures: [{ id: "b", detail: "Built-in records cannot be deleted" }],
			},
			nameOf,
		),
	).toBe(
		"1 item was not deleted. Handbook: Built-in records cannot be deleted.",
	);
	expect(
		batchFailureMessage(
			{
				deleted: [],
				failures: [
					{ id: "a", detail: "Not found" },
					{ id: "gone", detail: "Not found" },
				],
			},
			nameOf,
		),
	).toBe("2 items were not deleted. Policies: Not found; gone: Not found.");
});
