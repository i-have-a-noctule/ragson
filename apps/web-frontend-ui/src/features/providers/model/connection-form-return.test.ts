import { expect, test } from "vitest";
import {
	connectionFormReturn,
	connectionFormSearchSchema,
} from "./connection-form-return";

test("returns to the connection details when the edit screen came from them", () => {
	expect(
		connectionFormReturn({ from: "details", role: "llm" }, "user:openai"),
	).toEqual({
		screen: "details",
		connectionId: "user:openai",
		search: { section: undefined, role: "llm" },
	});
});

test("returns to the role default that opened the screen", () => {
	expect(connectionFormReturn({ role: "embedding" }, null)).toEqual({
		screen: "role",
		role: "embedding",
	});
	expect(
		connectionFormReturn({ from: "details", role: "rerank" }, null),
	).toEqual({ screen: "role", role: "rerank" });
});

test("returns to the Models tab it came from, else to the Models screen", () => {
	expect(connectionFormReturn({ section: "connections" }, "user:a")).toEqual({
		screen: "section",
		search: { section: "connections" },
	});
	expect(connectionFormReturn({}, null)).toEqual({
		screen: "section",
		search: { section: undefined },
	});
});

test("drops an unknown origin from the link", () => {
	expect(
		connectionFormSearchSchema.parse({ from: "drawer", role: "judge" }),
	).toEqual({ from: undefined, role: undefined });
});
