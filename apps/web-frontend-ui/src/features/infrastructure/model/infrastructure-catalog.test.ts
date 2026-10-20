import { expect, test } from "vitest";

import { describeCopy, describeReadOnlySource } from "./infrastructure-catalog";
import type { InfrastructureConnectionView } from "./infrastructure-types";

const chroma: InfrastructureConnectionView = {
	connection_id: "builtin:chroma",
	infrastructure_type: "chroma",
	type_display_name: "Chroma",
	kind: "vector_store",
	display_name: "Chroma",
	source: "builtin",
	editable: false,
	active: true,
	settings: {},
	secret_hints: {},
	status: { state: "ok", checks: [] },
	created_at: null,
	updated_at: null,
};

test("describes where a read-only connection comes from", () => {
	expect(describeReadOnlySource(chroma, undefined)).toMatch(/Always available/);
	expect(
		describeReadOnlySource({ ...chroma, source: "environment" }, undefined),
	).toBe("Configured from environment variables.");
});

test("describes a database copy", () => {
	const copy = {
		source_connection_id: "a",
		target_connection_id: "b",
		state: "succeeded" as const,
		executions_copied: 3,
		datasets_copied: 1,
		experiments_copied: 0,
		started_at: "2026-01-01T00:00:00Z",
	};
	expect(describeCopy(copy)).toBe(
		"Copy finished · 3 runs, 1 datasets, 0 experiments",
	);
	expect(describeCopy({ ...copy, state: "failed" })).toBe(
		"Copy failed: unknown error",
	);
});
