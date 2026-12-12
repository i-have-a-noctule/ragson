import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import type {
	DraftFileContent,
	DraftTreeEntry,
} from "../model/knowledge-base-draft-types";
import { BundleBrowser } from "./BundleBrowser";

const HANDBOOK: DraftTreeEntry = {
	path: "hr/handbook.pdf",
	kind: "asset",
	title: "Handbook",
	concept_type: "guide",
	format: "pdf",
	size_bytes: 4096,
	parsed: true,
	characters: 40,
};
const SCAN: DraftTreeEntry = {
	...HANDBOOK,
	path: "scan.png",
	title: "Scan",
	format: "image",
	parsed: false,
	characters: 0,
};
const HANDBOOK_METADATA = `---
type: guide
title: "Handbook"
resource: "handbook.pdf"
---

The rules for the staff.
`;

function Browser({
	entry,
	content,
}: {
	entry: DraftTreeEntry;
	content: DraftFileContent;
}) {
	const file = useQuery({
		queryKey: ["file", entry.path],
		queryFn: () => content,
		initialData: content,
	});
	return (
		<BundleBrowser
			entries={[HANDBOOK, SCAN]}
			selectedPath={entry.path}
			onSelect={() => undefined}
			file={file}
			originalUrlOf={(path) => `/api/original/${path}`}
		/>
	);
}

const renderBrowser = (entry: DraftTreeEntry, content: DraftFileContent) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<Browser entry={entry} content={content} />
		</QueryClientProvider>,
	);

test("an original shows its metadata, its parsed preview and a download link", () => {
	renderBrowser(HANDBOOK, {
		path: HANDBOOK.path,
		content: HANDBOOK_METADATA,
		preview: "# Handbook\n\nLeave is 20 days.",
	});

	expect(
		screen.getByRole("link", { name: "Download original" }),
	).toHaveAttribute("href", "/api/original/hr/handbook.pdf");
	expect(screen.getByText("The rules for the staff.")).toBeInTheDocument();
	expect(screen.getByText(/Leave is 20 days\./)).toBeInTheDocument();
	expect(
		screen.getByRole("button", { name: /^handbook\.pdf/ }),
	).toHaveAttribute("aria-current", "true");
});

test("an image says that no index reads it", () => {
	renderBrowser(SCAN, {
		path: SCAN.path,
		content: '---\ntype: guide\ntitle: "Scan"\n---\n',
		preview: null,
	});

	expect(
		screen.getByText(
			"This file has no text preview. It is kept, but no index reads it.",
		),
	).toBeInTheDocument();
});
