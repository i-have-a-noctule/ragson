import { expect, test } from "vitest";
import {
	storeConnectionFormReturn,
	storeConnectionFormSearchSchema,
} from "./connection-form-return";

test("returns to the connection details, keeping the chooser they came from", () => {
	expect(
		storeConnectionFormReturn(
			{ from: "details", kind: "vector_store" },
			"user:qdrant",
		),
	).toEqual({
		screen: "details",
		connectionId: "user:qdrant",
		search: { kind: "vector_store" },
	});
});

test("returns to the chooser of the kind that opened the screen", () => {
	expect(
		storeConnectionFormReturn({ from: "chooser", kind: "database" }, null),
	).toEqual({ screen: "chooser", kind: "database" });
});

test("returns to the Storage screen otherwise", () => {
	expect(storeConnectionFormReturn({ kind: "graph_store" }, null)).toEqual({
		screen: "section",
	});
	expect(storeConnectionFormReturn({ from: "chooser" }, null)).toEqual({
		screen: "section",
	});
	expect(storeConnectionFormReturn({ from: "details" }, null)).toEqual({
		screen: "section",
	});
});

test("drops an unknown origin or kind from the link", () => {
	expect(
		storeConnectionFormSearchSchema.parse({ from: "drawer", kind: "cache" }),
	).toEqual({ from: undefined, kind: undefined });
});
