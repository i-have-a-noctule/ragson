import { describe, expect, it } from "vitest";

import { ApiError, BackendUnreachableError } from "@/shared/api/errors";
import {
	passwordChangeFailure,
	setupFailure,
	signInFailure,
} from "./auth-failures";

describe("auth failures", () => {
	it("names a wrong sign-in without saying which field is wrong", () => {
		expect(signInFailure(new ApiError("wrong", 401)).title).toBe(
			"Wrong username or password",
		);
	});

	it("names an old setup link and a finished setup", () => {
		expect(setupFailure(new ApiError("token", 403)).title).toBe(
			"This setup link no longer works",
		);
		expect(setupFailure(new ApiError("done", 409)).title).toBe(
			"The admin account already exists",
		);
	});

	it("names a wrong current password", () => {
		expect(passwordChangeFailure(new ApiError("wrong", 403)).title).toBe(
			"Wrong current password",
		);
	});

	it("keeps the server message for any other failure", () => {
		const failure = signInFailure(
			new BackendUnreachableError("Could not reach"),
		);
		expect(failure).toEqual({
			title: "The sign-in failed",
			detail: "Could not reach",
		});
		expect(setupFailure(new Error("boom")).detail).toMatch(/Ragson is running/);
	});
});
