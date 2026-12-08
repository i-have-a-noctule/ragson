import { describe, expect, it } from "vitest";
import { assetFileView } from "./asset-file-view";
import type { DraftTreeEntry } from "./knowledge-base-draft-types";

const BUDGET: DraftTreeEntry = {
	path: "finance/budget-2026.xlsx",
	kind: "asset",
	title: "Budget 2026",
	concept_type: "reference",
	format: "xlsx",
	size_bytes: 2048,
	parsed: true,
	characters: 120,
};

const METADATA = `---
type: reference
title: "Budget \\"2026\\""
description: "Monthly budget per department."
tags: ["finance", "budget"]
status: stable
resource: "budget-2026.xlsx"
---

The sheet lists the budget of each department.

## Related

- [Expense policy \\[2026\\]](../policies/expense-policy.pdf.md)
`;

describe("assetFileView", () => {
	it("splits the metadata into facts, the summary and related originals", () => {
		const view = assetFileView(
			{ path: BUDGET.path, content: METADATA, preview: "| a |" },
			BUDGET,
		);

		expect(view.title).toBe('Budget "2026"');
		expect(view.description).toBe("Monthly budget per department.");
		expect(view.facts).toEqual([
			{ label: "Type", value: "reference" },
			{ label: "Format", value: "xlsx" },
			{ label: "Size", value: "2 KB" },
			{ label: "Tags", value: "finance, budget" },
		]);
		expect(view.summary).toBe("The sheet lists the budget of each department.");
		expect(view.related).toEqual([
			{ title: "Expense policy [2026]", path: "policies/expense-policy.pdf" },
		]);
	});

	it("has no summary and no related originals for a metadata file without a body", () => {
		const view = assetFileView(
			{
				path: "scan.png",
				content: '---\ntype: reference\ntitle: "Scan"\n---\n',
				preview: null,
			},
			{ ...BUDGET, path: "scan.png", format: "image" },
		);

		expect(view.summary).toBeNull();
		expect(view.related).toEqual([]);
		expect(view.facts.map((fact) => fact.label)).toEqual([
			"Type",
			"Format",
			"Size",
		]);
	});
});
