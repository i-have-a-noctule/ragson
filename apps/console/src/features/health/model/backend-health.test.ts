import { expect, test } from "vitest";

import {
	describeHealth,
	type HealthStatus,
	isRagBackendHealth,
} from "./backend-health";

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
			lexical_store: false,
			knowledge_bases: "ready",
		}),
	).toEqual({
		state: "degraded",
		text: "Vector store and Graph store and Lexical store unreachable",
	});
	expect(
		describeHealth({
			status: "ok",
			vector_store: true,
			database: true,
			graph_store: true,
			lexical_store: true,
			knowledge_bases: "ready",
		}).state,
	).toBe("ok");
});

test("an unreachable store outranks the knowledge base sync", () => {
	expect(
		describeHealth({
			status: "degraded",
			vector_store: false,
			database: true,
			graph_store: null,
			lexical_store: true,
			knowledge_bases: "syncing",
		}).state,
	).toBe("degraded");
});

test("describes the knowledge base sync of a reachable backend", () => {
	const reachable: Omit<HealthStatus, "knowledge_bases"> = {
		status: "ok",
		vector_store: true,
		database: true,
		graph_store: null,
		lexical_store: true,
	};

	expect(describeHealth({ ...reachable, knowledge_bases: "syncing" })).toEqual({
		state: "syncing",
		text: "Syncing knowledge bases",
	});
	expect(describeHealth({ ...reachable, knowledge_bases: "failed" })).toEqual({
		state: "degraded",
		text: "Knowledge base sync failed",
	});
	expect(
		describeHealth({ ...reachable, knowledge_bases: "skipped" }).state,
	).toBe("ok");
});
