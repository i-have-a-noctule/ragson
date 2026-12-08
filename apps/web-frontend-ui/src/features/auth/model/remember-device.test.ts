import { describe, expect, it } from "vitest";

import { rememberDeviceLabel } from "./remember-device";

describe("rememberDeviceLabel", () => {
	it("names the days the server reported", () => {
		expect(rememberDeviceLabel(7)).toBe("Remember this device for 7 days");
		expect(rememberDeviceLabel(1)).toBe("Remember this device for 1 day");
	});

	it("shows no number before the server reports one", () => {
		expect(rememberDeviceLabel(undefined)).toBe("Remember this device");
	});
});
