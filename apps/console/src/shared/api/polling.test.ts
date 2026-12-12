import { expect, test } from "vitest";

import { isTerminal, POLL_INTERVAL_MS, pollUntilTerminal } from "./polling";

test.each([
	"pending",
	"running",
	"building",
	"downloading",
	"converting",
	"composing",
	"validating",
	"publishing",
])("%s is still active", (status) => {
	expect(isTerminal(status)).toBe(false);
	expect(pollUntilTerminal(status)).toBe(POLL_INTERVAL_MS);
});

test.each([
	"completed",
	"failed",
	"done",
	"ready",
	"published",
	"succeeded",
	null,
	undefined,
])("%s is terminal", (status) => {
	expect(isTerminal(status)).toBe(true);
	expect(pollUntilTerminal(status)).toBe(false);
});
