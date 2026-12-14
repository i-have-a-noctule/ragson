import { expect, test } from "vitest";
import { formatTimeAgo } from "./time-ago";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const secondsBefore = (seconds: number) =>
	new Date(NOW - seconds * 1000).toISOString();

test("reads the time since a call in the largest whole unit", () => {
	expect(formatTimeAgo(secondsBefore(20), NOW)).toBe("just now");
	expect(formatTimeAgo(secondsBefore(90), NOW)).toBe("1 min ago");
	expect(formatTimeAgo(secondsBefore(3 * 3600 + 120), NOW)).toBe("3 h ago");
	expect(formatTimeAgo(secondsBefore(26 * 3600), NOW)).toBe("1 day ago");
	expect(formatTimeAgo(secondsBefore(50 * 3600), NOW)).toBe("2 days ago");
});
