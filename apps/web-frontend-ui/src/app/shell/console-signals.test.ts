import { expect, test } from "vitest";

import {
	architecturesSignal,
	connectionsHealth,
	connectionsSignal,
	experimentsSignal,
	knowledgeBasesSignal,
	testsetsSignal,
} from "./console-signals";

test("experiments show running work before queued work and totals", () => {
	expect(experimentsSignal(["running", "pending", "completed"])).toEqual({
		line: "1 running",
		level: "busy",
		count: "3",
		attention: true,
	});
	expect(experimentsSignal(["pending", "completed"]).line).toBe("1 queued");
	expect(experimentsSignal(["completed", "completed"])).toEqual({
		line: "2 experiments",
		level: "ok",
		count: "2",
		attention: false,
	});
	expect(experimentsSignal([]).level).toBe("idle");
});

test("failed experiments raise an alert above running work", () => {
	expect(
		experimentsSignal(["running", "failed", "failed", "completed"]),
	).toEqual({
		line: "2 failed",
		level: "alert",
		count: "4",
		attention: true,
	});
});

test("knowledge bases rank ingestion errors above pending indexes", () => {
	const ready = { ingested: true, last_ingestion_error: null };
	const pending = { ingested: false, last_ingestion_error: null };
	const broken = { ingested: true, last_ingestion_error: "boom" };
	expect(knowledgeBasesSignal([ready, pending, broken]).level).toBe("alert");
	expect(knowledgeBasesSignal([ready, pending])).toEqual({
		line: "1 not indexed",
		level: "idle",
		count: "2",
		attention: true,
	});
	expect(knowledgeBasesSignal([ready, ready]).line).toBe("2 ready");
	expect(knowledgeBasesSignal([]).level).toBe("idle");
});

test("testsets count the test sets and show their cases in the line", () => {
	expect(testsetsSignal([{ case_count: 1 }]).line).toBe("1 case");
	expect(testsetsSignal([{ case_count: 4 }, { case_count: 6 }])).toEqual({
		line: "10 cases",
		level: "ok",
		count: "2",
		attention: false,
	});
	expect(testsetsSignal([]).level).toBe("idle");
});

test("architectures count the catalog", () => {
	expect(architecturesSignal(7)).toEqual({
		line: "7 architectures",
		level: "ok",
		count: "7",
		attention: false,
	});
});

test("connections alert on failing or degraded states", () => {
	expect(connectionsSignal(["ok", "failing", "degraded"])).toEqual({
		line: "1 failing",
		level: "alert",
		count: "1/3",
		attention: true,
	});
	expect(connectionsSignal(["ok", "degraded"]).line).toBe("1 partly working");
	expect(connectionsSignal(["ok", "unverified"])).toEqual({
		line: "1 of 2 working",
		level: "ok",
		count: "1/2",
		attention: false,
	});
	expect(connectionsSignal([]).level).toBe("idle");
	expect(connectionsHealth(["ok", "failing"])).toEqual({
		healthy: 1,
		total: 2,
		level: "alert",
	});
});

test("empty sections keep their description", () => {
	const emptySignals = [
		experimentsSignal([]),
		knowledgeBasesSignal([]),
		testsetsSignal([]),
		connectionsSignal([]),
	];
	for (const signal of emptySignals) {
		expect(signal).toMatchObject({ count: "0", attention: false });
	}
});
