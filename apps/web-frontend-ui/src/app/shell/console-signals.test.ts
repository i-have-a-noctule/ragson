import { expect, test } from "vitest";

import {
	architecturesSignal,
	connectionsHealth,
	connectionsSignal,
	datasetsSignal,
	experimentsSignal,
	knowledgeBasesSignal,
	runsSignal,
} from "./console-signals";

test("experiments show running work before queued work and totals", () => {
	expect(experimentsSignal(["running", "pending", "completed"])).toEqual({
		line: "1 running",
		level: "busy",
		count: "3",
		attention: true,
	});
	expect(experimentsSignal(["pending", "completed"]).line).toBe("1 queued");
	expect(experimentsSignal(["completed", "failed"])).toEqual({
		line: "2 experiments",
		level: "ok",
		count: "2",
		attention: false,
	});
	expect(experimentsSignal([]).level).toBe("idle");
});

test("runs raise an alert for failures and count completed runs", () => {
	expect(runsSignal(["failed", "completed", "failed"])).toEqual({
		line: "2 failed",
		level: "alert",
		count: "1",
		attention: true,
	});
	expect(runsSignal(["failed"]).attention).toBe(true);
	expect(runsSignal(["completed", "running"]).line).toBe("1 completed");
	expect(runsSignal(["running"]).level).toBe("idle");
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

test("datasets count their cases", () => {
	expect(datasetsSignal([{ case_count: 1 }]).line).toBe("1 case");
	expect(datasetsSignal([{ case_count: 4 }, { case_count: 6 }])).toEqual({
		line: "10 cases",
		level: "ok",
		count: "10",
		attention: false,
	});
	expect(datasetsSignal([]).level).toBe("idle");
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
		runsSignal([]),
		knowledgeBasesSignal([]),
		datasetsSignal([]),
		connectionsSignal([]),
	];
	for (const signal of emptySignals) {
		expect(signal).toMatchObject({ count: "0", attention: false });
	}
});
