import { describe, expect, it } from "vitest";

import { setupTokenFromLink } from "./setup-link";

describe("setupTokenFromLink", () => {
	it("reads the token of the link that the terminal prints", () => {
		expect(
			setupTokenFromLink("http://localhost:8080/setup#token=7c1e0b9a"),
		).toBe("7c1e0b9a");
	});

	it("finds no token in a plain address, an empty token or a bare token", () => {
		expect(setupTokenFromLink("http://localhost:8080/setup")).toBeNull();
		expect(setupTokenFromLink("http://localhost:8080/setup#token=")).toBeNull();
		expect(setupTokenFromLink("7c1e0b9a")).toBeNull();
	});
});
