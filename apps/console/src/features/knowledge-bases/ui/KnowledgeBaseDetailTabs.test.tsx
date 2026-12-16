import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";

import { ApiError } from "@/shared/api/errors";

import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import { KnowledgeBaseDetailsTab } from "./KnowledgeBaseDetailsTab";
import { KnowledgeBaseIndexesTab } from "./KnowledgeBaseIndexesTab";
import { WithRouter } from "./test-router";

const updateDetails = vi.hoisted(() => ({
	mutateAsync: vi.fn(async () => ({})),
	isPending: false,
}));

vi.mock("../api/knowledge-base-mutations", () => ({
	useUpdateKnowledgeBaseDetails: () => updateDetails,
}));

const knowledgeBase: KnowledgeBaseInfo = {
	id: "support-tickets",
	name: "Support tickets",
	description: "Tickets exported from the help desk.",
	origin: "uploaded",
	ingested: true,
	documents: 640,
	chunks: 9120,
	embedding_model: "text-embedding-3-small",
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
	preloaded: false,
};

const indexes: IndexInfo[] = [
	{
		index_id: "default",
		knowledge_base_id: "support-tickets",
		is_default: true,
		uses_current_embedding_model: true,
		vector_store_connection_id: "builtin:chroma",
		vector_store_name: "Chroma",
		options: { quantization: "none" },
		vector_store_type: "chroma",
		in_default_vector_store: true,
		status: "ready",
		chunks: 9120,
		chunker: "fixed_size",
		embedding_model: "text-embedding-3-small",
	},
	{
		index_id: "semantic-p95",
		knowledge_base_id: "support-tickets",
		is_default: false,
		uses_current_embedding_model: true,
		vector_store_connection_id: "builtin:chroma",
		vector_store_name: "Chroma",
		options: { quantization: "none" },
		vector_store_type: "chroma",
		in_default_vector_store: true,
		status: "failed",
		chunks: 0,
		chunker: "semantic",
		error: "The embedding provider timed out.",
	},
	{
		index_id: "recursive-800-100",
		knowledge_base_id: "support-tickets",
		is_default: false,
		uses_current_embedding_model: true,
		vector_store_connection_id: "builtin:chroma",
		vector_store_name: "Chroma",
		options: { quantization: "none" },
		vector_store_type: "chroma",
		in_default_vector_store: true,
		status: "ready",
		chunks: 4100,
		chunker: "recursive",
		embedding_model: "text-embedding-3-small",
	},
];

function renderWithProviders(children: ReactNode) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<WithRouter>{children}</WithRouter>
		</QueryClientProvider>,
	);
}

function renderIndexesTab(
	overrides: Partial<Parameters<typeof KnowledgeBaseIndexesTab>[0]> = {},
) {
	const props = {
		knowledgeBase,
		indexes,
		loadError: undefined,
		onDeleteIndexes: vi.fn(async () => {}),
		onMakeDefaultIndex: vi.fn(async () => {}),
		...overrides,
	};
	renderWithProviders(<KnowledgeBaseIndexesTab {...props} />);
	return props;
}

const rowOf = (indexLabel: string) => {
	const table = screen.getByRole("table", {
		name: "Indexes of support-tickets",
	});
	const row = within(table)
		.getAllByRole("row")
		.find((each) => within(each).queryByText(indexLabel));
	if (!row) throw new Error(`the row of ${indexLabel} is missing`);
	return row;
};

test("links Build index to the index builder, which returns to this tab", () => {
	renderIndexesTab();

	expect(screen.getByRole("link", { name: "Build index" })).toHaveAttribute(
		"href",
		"/knowledge-bases/new-index?knowledgeBaseId=support-tickets&from=details",
	);
});

test("offers the first index build when the knowledge base has none", () => {
	renderIndexesTab({ indexes: [] });

	expect(screen.getByText("No index yet")).toBeInTheDocument();
	expect(
		screen.getByRole("link", { name: "Build first index" }),
	).toBeInTheDocument();
});

test("deletes an index after a second click and reports it", async () => {
	const props = renderIndexesTab();

	const row = rowOf("Semantic p95");
	await userEvent.click(
		within(row).getByRole("button", { name: "Delete semantic-p95" }),
	);
	expect(props.onDeleteIndexes).not.toHaveBeenCalled();
	await userEvent.click(
		within(row).getByRole("button", { name: "Delete for good" }),
	);

	expect(props.onDeleteIndexes).toHaveBeenCalledWith([indexes[1]]);
	expect(
		await screen.findByText("Deleted index Semantic p95."),
	).toBeInTheDocument();
});

test("shows the backend message when deleting an index fails", async () => {
	renderIndexesTab({
		onDeleteIndexes: vi.fn(async () => {
			throw new ApiError("The vector store is unreachable.", 503);
		}),
	});

	const row = rowOf("Semantic p95");
	await userEvent.click(
		within(row).getByRole("button", { name: "Delete semantic-p95" }),
	);
	await userEvent.click(
		within(row).getByRole("button", { name: "Delete for good" }),
	);

	expect(
		await screen.findByText("The vector store is unreachable."),
	).toBeInTheDocument();
});

test("makes a ready index the default and leaves failed ones alone", async () => {
	const props = renderIndexesTab();

	expect(
		within(rowOf("Semantic p95")).queryByRole("button", {
			name: "Make default",
		}),
	).not.toBeInTheDocument();
	await userEvent.click(
		within(rowOf("Recursive split 800")).getByRole("button", {
			name: "Make default",
		}),
	);

	expect(props.onMakeDefaultIndex).toHaveBeenCalledWith(indexes[2]);
	expect(
		await screen.findByText(
			"Recursive split 800 +1 is now the default index. The previous default is kept as its own index.",
		),
	).toBeInTheDocument();
});

test("saves edited details once a field changes", async () => {
	updateDetails.mutateAsync.mockClear();
	renderWithProviders(
		<KnowledgeBaseDetailsTab
			knowledgeBase={knowledgeBase}
			onDeleted={vi.fn()}
		/>,
	);
	const save = screen.getByRole("button", { name: "Save details" });
	expect(save).toBeDisabled();

	const name = screen.getByRole("textbox", { name: "Knowledge base name" });
	await userEvent.clear(name);
	await userEvent.type(name, "  Help desk  ");
	await userEvent.clear(
		screen.getByRole("textbox", { name: "Knowledge base description" }),
	);
	await userEvent.click(
		screen.getByRole("combobox", { name: "Text language" }),
	);
	await userEvent.click(screen.getByRole("option", { name: "Spanish" }));
	await userEvent.click(save);

	expect(updateDetails.mutateAsync).toHaveBeenCalledWith({
		knowledgeBaseId: "support-tickets",
		details: {
			name: "Help desk",
			description: null,
			text_language: "spanish",
		},
	});
	expect(
		await screen.findByText("Saved the details of Help desk."),
	).toBeInTheDocument();
});

test("refuses to save a blank name", async () => {
	updateDetails.mutateAsync.mockClear();
	renderWithProviders(
		<KnowledgeBaseDetailsTab
			knowledgeBase={knowledgeBase}
			onDeleted={vi.fn()}
		/>,
	);

	await userEvent.clear(
		screen.getByRole("textbox", { name: "Knowledge base name" }),
	);

	expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
	expect(
		screen.getByText("Name the knowledge base first."),
	).toBeInTheDocument();
	expect(updateDetails.mutateAsync).not.toHaveBeenCalled();
});

test("offers no editing and no delete for a built-in knowledge base", () => {
	renderWithProviders(
		<KnowledgeBaseDetailsTab
			knowledgeBase={{ ...knowledgeBase, origin: "built_in" }}
			onDeleted={vi.fn()}
		/>,
	);

	expect(
		screen.queryByRole("textbox", { name: "Knowledge base name" }),
	).not.toBeInTheDocument();
	expect(
		screen.queryByRole("button", { name: "Delete knowledge base" }),
	).not.toBeInTheDocument();
	expect(
		screen.getByText("Seed knowledge base. It cannot be edited or deleted."),
	).toBeInTheDocument();
});
