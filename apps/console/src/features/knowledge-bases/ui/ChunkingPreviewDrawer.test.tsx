import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { ChunkingPreviewDrawer } from "./ChunkingPreviewDrawer";

const renderDrawer = (documentCount: number | undefined) =>
	render(
		<ChunkingPreviewDrawer
			knowledgeBaseId="support-tickets"
			documentCount={documentCount}
			chunking={{
				chunker: "whole_doc",
				include_breadcrumb: false,
				tabular_strategy: "table_profiles",
				chunk_context: "none",
			}}
			embedding={null}
		/>,
	);

test("offers the chunk preview for a knowledge base of normal size", () => {
	renderDrawer(640);
	expect(
		screen.getByRole("button", { name: "Preview every chunk" }),
	).toBeEnabled();
});

test("turns the chunk preview off at 10,000 documents and says why", () => {
	renderDrawer(12_000);
	const trigger = screen.getByRole("button", { name: "Preview every chunk" });
	expect(trigger).toBeDisabled();
	expect(trigger).toHaveAccessibleDescription(
		"Preview is off at 10,000 documents or more.",
	);
});
