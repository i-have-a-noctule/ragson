import { expect, test } from "vitest";

import { experimentStats } from "./experiment-stats";

test("groups running and queued experiments as active", () => {
	expect(
		experimentStats([
			{ status: "running" },
			{ status: "pending" },
			{ status: "completed" },
			{ status: "failed" },
			{ status: "completed" },
		]),
	).toEqual({ total: 5, active: 2, completed: 2, failed: 1 });
});

test("returns zeros for no experiments", () => {
	expect(experimentStats([])).toEqual({
		total: 0,
		active: 0,
		completed: 0,
		failed: 0,
	});
});
