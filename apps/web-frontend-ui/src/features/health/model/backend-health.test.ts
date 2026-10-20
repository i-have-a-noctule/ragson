import { expect, test } from "vitest";

import { describeHealth, isRagBackendHealth } from "./backend-health";

test("recognises a rag-backend health body", () => {
	expect(
		isRagBackendHealth({
			status: "ok",
			vector_store: true,
			database: true,
			graph_store: null,
		}),
	).toBe(true);
	expect(isRagBackendHealth({ status: "ok" })).toBe(false);
	expect(isRagBackendHealth(null)).toBe(false);
});

test("names every unreachable store", () => {
	expect(
		describeHealth({
			status: "degraded",
			vector_store: false,
			database: true,
			graph_store: false,
		}),
	).toEqual({
		state: "degraded",
		text: "Vector store and Graph store unreachable",
	});
	expect(
		describeHealth({
			status: "ok",
			vector_store: true,
			database: true,
			graph_store: true,
		}).state,
	).toBe("ok");
});
