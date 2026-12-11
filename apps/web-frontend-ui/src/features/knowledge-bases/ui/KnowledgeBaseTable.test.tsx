import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { ApiError } from "@/shared/api/errors";

import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import { DefaultIndexChooser } from "./DefaultIndexChooser";
import { KnowledgeBaseTable } from "./KnowledgeBaseTable";
import { WithRouter } from "./test-router";

const knowledgeBase: KnowledgeBaseInfo = {
	id: "support-tickets",
	name: "Support tickets",
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 640,
	chunks: 9120,
	embedding_model: "text-embedding-3-small",
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
};

const indexes: IndexInfo[] = [
	{
		index_id: "default",
		knowledge_base_id: "support-tickets",
		is_default: true,
		uses_current_embedding_model: true,
		vector_store_connection_id: "builtin:chroma",
		vector_store_name: "Chroma",
		vector_store_type: "chroma",
		in_default_vector_store: true,
		status: "ready",
		chunks: 9120,
		chunker: "fixed_size",
	},
	{
		index_id: "semantic-p95",
		knowledge_base_id: "support-tickets",
		is_default: false,
		uses_current_embedding_model: true,
		vector_store_connection_id: "builtin:chroma",
		vector_store_name: "Chroma",
		vector_store_type: "chroma",
		in_default_vector_store: true,
		status: "ready",
		chunks: 7400,
		chunker: "semantic",
	},
];

const staged = { knowledgeBase, indexes, state: "ready" as const };

test("shows the status and the default index of a ready row and opens its picker", async () => {
	const onOpenDefaultIndex = vi.fn();
	render(
		<WithRouter>
			<KnowledgeBaseTable
				staged={[staged]}
				tableStatus="success"
				onRetry={vi.fn()}
				status={undefined}
				onStatusChange={vi.fn()}
				onDelete={vi.fn(async () => {})}
				onOpenDefaultIndex={onOpenDefaultIndex}
			/>
		</WithRouter>,
	);

	const picker = screen.getByRole("button", {
		name: /Change the default index of Support tickets/,
	});
	expect(picker).toHaveTextContent("default");
	expect(screen.getByText("Ready")).toBeInTheDocument();

	await userEvent.click(picker);
	expect(onOpenDefaultIndex).toHaveBeenCalledWith("support-tickets");
});

test("says no knowledge base has the chosen status and offers to clear it", async () => {
	const onStatusChange = vi.fn();
	render(
		<WithRouter>
			<KnowledgeBaseTable
				staged={[staged]}
				tableStatus="success"
				onRetry={vi.fn()}
				status="attention"
				onStatusChange={onStatusChange}
				onDelete={vi.fn(async () => {})}
				onOpenDefaultIndex={vi.fn()}
			/>
		</WithRouter>,
	);

	expect(
		screen.getByText("No knowledge base needs attention"),
	).toBeInTheDocument();
	await userEvent.click(
		screen.getAllByRole("button", { name: "Clear filter" })[0],
	);
	expect(onStatusChange).toHaveBeenCalledWith(undefined);
});

test("makes another ready index the default from the chooser", async () => {
	const onMakeDefault = vi.fn(async () => {});
	render(
		<WithRouter>
			<DefaultIndexChooser staged={staged} onMakeDefault={onMakeDefault} />
		</WithRouter>,
	);

	expect(screen.getAllByRole("button", { name: "Make default" })).toHaveLength(
		1,
	);
	await userEvent.click(screen.getByRole("button", { name: "Make default" }));
	expect(onMakeDefault).toHaveBeenCalledWith(indexes[1]);
});

test("reports the backend message when the default cannot change", async () => {
	render(
		<WithRouter>
			<DefaultIndexChooser
				staged={staged}
				onMakeDefault={vi.fn(async () => {
					throw new ApiError("The index is still building.", 409);
				})}
			/>
		</WithRouter>,
	);

	await userEvent.click(screen.getByRole("button", { name: "Make default" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"The index is still building.",
	);
});
