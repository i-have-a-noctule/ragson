import { expect, test } from "vitest";

import {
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
	});
	expect(experimentsSignal(["pending", "completed"]).line).toBe("1 queued");
	expect(experimentsSignal(["completed", "failed"])).toEqual({
		line: "2 experiments",
		level: "ok",
	});
	expect(experimentsSignal([]).level).toBe("idle");
});

test("runs raise an alert for failures", () => {
	expect(runsSignal(["failed", "completed", "failed"])).toEqual({
		line: "2 failed",
		level: "alert",
	});
	expect(runsSignal(["completed", "running"]).line).toBe("1 completed");
	expect(runsSignal(["running"]).level).toBe("idle");
});

test("knowledge bases rank ingestion errors above pending indexes", () => {
	const ready = { ingested: true, last_ingestion_error: null };
	const pending = { ingested: false, last_ingestion_error: null };
	const broken = { ingested: true, last_ingestion_error: "boom" };
	expect(knowledgeBasesSignal([ready, pending, broken]).level).toBe("alert");
	expect(knowledgeBasesSignal([ready, pending]).line).toBe("1 not indexed");
	expect(knowledgeBasesSignal([ready, ready]).line).toBe("2 ready");
	expect(knowledgeBasesSignal([]).level).toBe("idle");
});

test("datasets count their cases", () => {
	expect(datasetsSignal([{ case_count: 1 }]).line).toBe("1 case");
	expect(datasetsSignal([{ case_count: 4 }, { case_count: 6 }]).line).toBe(
		"10 cases",
	);
	expect(datasetsSignal([]).level).toBe("idle");
});

test("connections alert on failing or degraded states", () => {
	expect(connectionsSignal(["ok", "failing", "degraded"]).line).toBe(
		"1 failing",
	);
	expect(connectionsSignal(["ok", "degraded"]).line).toBe("1 partly working");
	expect(connectionsSignal(["ok", "unverified"]).line).toBe("1 of 2 working");
	expect(connectionsSignal([]).level).toBe("idle");
	expect(connectionsHealth(["ok", "failing"])).toEqual({
		healthy: 1,
		total: 2,
		level: "alert",
	});
});
