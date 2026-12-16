import { expect, test } from "vitest";
import { codingAgentPresenceOf } from "./coding-agent";

test("a known agent without a recent call is seen", () => {
	expect(codingAgentPresenceOf({ activeHosts: 0, knownHosts: 1 })).toBe("seen");
	expect(codingAgentPresenceOf({ activeHosts: 1, knownHosts: 1 })).toBe(
		"active",
	);
	expect(codingAgentPresenceOf({ activeHosts: 0, knownHosts: 0 })).toBe("none");
});
