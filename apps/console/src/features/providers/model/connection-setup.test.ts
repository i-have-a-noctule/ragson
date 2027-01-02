import { describe, expect, it } from "vitest";
import { connectionFormSearchSchema } from "./connection-form-return";
import { firstSetupStep } from "./connection-setup";
import type { ProviderConnectionView } from "./provider-types";

/**
 * Catches:
 * - a user who signed in at OpenAI and lands on the sign-in step again
 * - a sign-in error in the address that breaks the screen
 */

const signedIn: ProviderConnectionView = {
	connection_id: "plan-1",
	provider_type: "chatgpt_plan",
	provider_display_name: "ChatGPT subscription",
	display_name: "ChatGPT subscription",
	enabled_capabilities: ["llm"],
	settings: {},
	secret_hints: { account: "user@example.com" },
	source: "user",
	editable: true,
	capabilities: ["llm"],
	status: { state: "unverified", checks: [], checked_at: null },
	default_for_roles: [],
	created_at: null,
	updated_at: null,
};

describe("firstSetupStep", () => {
	it("opens the default models after a sign-in", () => {
		expect(firstSetupStep("chatgpt_plan", signedIn)).toBe("models");
	});

	it("opens the sign-in again when it failed", () => {
		expect(firstSetupStep("chatgpt_plan", null)).toBe("connect");
	});

	it("starts at the providers without a choice", () => {
		expect(firstSetupStep(null, null)).toBe("provider");
	});
});

describe("connectionFormSearchSchema", () => {
	it("drops a sign-in error that it does not know", () => {
		expect(
			connectionFormSearchSchema.parse({ signInError: "invented" }).signInError,
		).toBeUndefined();
	});
});
