import { expect, test } from "vitest";

import {
	isProblemState,
	problemOf,
	summarizeCheckError,
} from "./connection-status";

test("summarizeCheckError keeps the first sentence and flags the rest as details", () => {
	expect(summarizeCheckError("Connection refused")).toEqual({
		summary: "Connection refused",
		hasDetails: false,
	});
	expect(
		summarizeCheckError(
			"Cannot reach Chroma at localhost:8010. Errno 61.\nTraceback line",
		),
	).toEqual({
		summary: "Cannot reach Chroma at localhost:8010.",
		hasDetails: true,
	});
	const long = summarizeCheckError("x".repeat(400));
	expect(long.summary).toHaveLength(160);
	expect(long.summary.endsWith("...")).toBe(true);
	expect(long.hasDetails).toBe(true);
});

test("only failing, degraded and unsupported connections are problems", () => {
	expect(isProblemState("failing")).toBe(true);
	expect(isProblemState("degraded")).toBe(true);
	expect(isProblemState("unsupported")).toBe(true);
	expect(isProblemState("ok")).toBe(false);
	expect(isProblemState("unverified")).toBe(false);
	expect(isProblemState("locked")).toBe(false);
});

test("problemOf reads the first failed check, or names the state when no check says why", () => {
	expect(problemOf({ state: "ok", checks: [] })).toBeNull();
	expect(
		problemOf({
			state: "failing",
			checks: [
				{ check_name: "llm", succeeded: true },
				{
					check_name: "embedding",
					succeeded: false,
					error: "Invalid API key. Status 401.",
				},
			],
		}),
	).toEqual({ summary: "Invalid API key.", hasDetails: true });
	expect(problemOf({ state: "degraded", checks: [] })).toEqual({
		summary: "Partly working",
		hasDetails: false,
	});
});
