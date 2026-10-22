import { expect, test } from "vitest";

import { bundleFileSections } from "./bundle-file-sections";

test("frontmatter fields are split from the body", () => {
	const sections = bundleFileSections(
		'---\ntype: concept\ntitle: "Leave"\n---\n\n# Leave\nBody',
	);
	expect(sections.frontmatter).toEqual([
		{ key: "type", value: "concept" },
		{ key: "title", value: '"Leave"' },
	]);
	expect(sections.body).toBe("# Leave\nBody");
});

test("indented lines continue the field above them", () => {
	const sections = bundleFileSections("---\ntags:\n  - leave\n  - hr\n---\n");
	expect(sections.frontmatter).toEqual([
		{ key: "tags", value: "- leave\n- hr" },
	]);
});

test("a file without a closed frontmatter fence is all body", () => {
	expect(bundleFileSections("# Title\n---\n")).toEqual({
		frontmatter: [],
		body: "# Title\n---\n",
	});
	expect(bundleFileSections("---\ntype: concept\n")).toEqual({
		frontmatter: [],
		body: "---\ntype: concept\n",
	});
});
