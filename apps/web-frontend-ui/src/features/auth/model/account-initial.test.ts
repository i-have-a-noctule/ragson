import { describe, expect, it } from "vitest";

import { accountInitial } from "./account-initial";

describe("accountInitial", () => {
	it("shows the first letter in upper case", () => {
		expect(accountInitial("bryan")).toBe("B");
	});

	it("shows a placeholder while the username is unknown", () => {
		expect(accountInitial("")).toBe("?");
	});
});
