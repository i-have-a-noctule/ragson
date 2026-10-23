import { expect, test } from "vitest";

import { monogramOf } from "./monogram";
import { placeholderKeys } from "./placeholder-keys";
import { primaryModifierLabel, searchShortcutLabel } from "./platform";
import { toggled } from "./set-membership";
import { vectorBars } from "./vector-bars";

test("names the platform's primary modifier key", () => {
	expect(primaryModifierLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X)")).toBe(
		"⌘",
	);
	expect(primaryModifierLabel("Mozilla/5.0 (Windows NT 10.0)")).toBe("Ctrl");
	expect(searchShortcutLabel("Mozilla/5.0 (Windows NT 10.0)")).toBe("Ctrl K");
});

test("adds or removes one member", () => {
	expect(toggled(["simple"], "agentic", true)).toEqual(["simple", "agentic"]);
	expect(toggled(["simple", "agentic"], "simple", false)).toEqual(["agentic"]);
	expect(toggled(new Set(["simple"]), "simple", true)).toEqual(["simple"]);
});

test("names placeholder slots", () => {
	expect(placeholderKeys(2)).toEqual(["placeholder-1", "placeholder-2"]);
});

test("samples the same bars from the same text, and survives empty text", () => {
	const shape = {
		count: 3,
		minimumPercent: 20,
		rangePercent: 80,
		sampleStride: 7,
	};
	const bars = vectorBars("Hybrid search", shape);
	expect(bars.map((bar) => bar.key)).toEqual(["bar-1", "bar-2", "bar-3"]);
	expect(bars).toEqual(vectorBars("Hybrid search", shape));
	expect(
		bars.every((bar) => bar.heightPercent >= 20 && bar.heightPercent < 100),
	).toBe(true);
	expect(vectorBars("", shape).map((bar) => bar.heightPercent)).toEqual([
		20, 20, 20,
	]);
});

test("a monogram is the first two letters of a name", () => {
	expect(monogramOf("Qdrant")).toBe("Qd");
	expect(monogramOf("pgvector")).toBe("Pg");
	expect(monogramOf("AWS Bedrock")).toBe("Aw");
	expect(monogramOf("  ")).toBe("?");
});
