import { expect, test } from "vitest";

import {
	describeFailedResponse,
	isRetryable,
	UNREACHABLE_MESSAGE,
} from "./api-error";
import { ApiError, BackendUnreachableError } from "./errors";

test("uses a string detail as the message", () => {
	expect(describeFailedResponse(409, { detail: "Name taken" })).toBe(
		"Name taken",
	);
});

test("joins validation issues", () => {
	const body = { detail: [{ msg: "Field required" }, { msg: "Too long" }] };
	expect(describeFailedResponse(422, body)).toBe("Field required. Too long");
});

test("explains an unknown route as an outdated backend", () => {
	expect(describeFailedResponse(404, { detail: "Not Found" })).toMatch(
		/older code/,
	);
});

test("explains an empty server error as an unreachable backend", () => {
	expect(describeFailedResponse(502, null)).toBe(UNREACHABLE_MESSAGE);
});

test("falls back to the status code", () => {
	expect(describeFailedResponse(418, { other: true })).toBe(
		"The backend answered with status 418.",
	);
});

test("offers a retry only when trying again can succeed", () => {
	expect(isRetryable(new BackendUnreachableError("down"))).toBe(true);
	expect(isRetryable(new ApiError("busy", 503))).toBe(true);
	expect(isRetryable(new ApiError("slow down", 429))).toBe(true);
	expect(isRetryable(new ApiError("gone", 410))).toBe(false);
	expect(isRetryable(new ApiError("missing", 404))).toBe(false);
});
