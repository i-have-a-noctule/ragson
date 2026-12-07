import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { ApiError } from "@/shared/api/errors";

import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import { KnowledgeBaseInspector } from "./KnowledgeBaseInspector";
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
};

const indexes: IndexInfo[] = [
	{
		index_id: "default",
		knowledge_base_id: "support-tickets",
		is_default: true,
		status: "ready",
		chunks: 9120,
		chunker: "fixed_size",
		embedding_model: "text-embedding-3-small",
	},
	{
		index_id: "semantic-p95",
		knowledge_base_id: "support-tickets",
		is_default: false,
		status: "failed",
		chunks: 0,
		chunker: "semantic",
		error: "The embedding provider timed out.",
	},
];

function renderInspector(
	overrides: Partial<Parameters<typeof KnowledgeBaseInspector>[0]> = {},
) {
	const props = {
		knowledgeBase,
		indexes,
		loadError: undefined,
		onDeleteIndexes: vi.fn(async () => {}),
		onMakeDefaultIndex: vi.fn(async () => {}),
		onDeleted: vi.fn(),
		...overrides,
	};
	render(
		<QueryClientProvider client={new QueryClient()}>
			<WithRouter>
				<KnowledgeBaseInspector {...props} />
			</WithRouter>
		</QueryClientProvider>,
	);
	return props;
}

test("shows the build track, the chunk count and flags a failed index", () => {
	renderInspector();

	const track = screen.getByRole("list", {
		name: "Build track of support-tickets",
	});
	const steps = within(track).getAllByRole("button");
	expect(steps.map((step) => step.textContent)).toEqual([
		"Source",
		"Organise",
		"Review bundle",
		"Chunking",
		"Build index",
	]);
	expect(steps[4]).toHaveAttribute("data-state", "failed");
	expect(screen.getByText("9,120")).toBeInTheDocument();
	expect(screen.getByText("Needs attention")).toBeInTheDocument();
});

test("opens a step with its stage summary", async () => {
	renderInspector();

	await userEvent.click(screen.getByRole("button", { name: "Organise" }));
	expect(screen.getByText("Converted")).toBeInTheDocument();
});

test("opens one stage panel at a time and closes it on a second click", async () => {
	renderInspector();
	const vectors = screen.getByRole("button", { name: "Build index" });

	await userEvent.click(vectors);
	expect(vectors).toHaveAttribute("aria-expanded", "true");
	expect(
		screen.getByRole("table", { name: "Indexes of support-tickets" }),
	).toBeInTheDocument();

	await userEvent.click(screen.getByRole("button", { name: "Chunking" }));
	expect(vectors).toHaveAttribute("aria-expanded", "false");
	expect(screen.queryByRole("table")).not.toBeInTheDocument();

	await userEvent.click(screen.getByRole("button", { name: "Chunking" }));
	expect(
		screen.queryByRole("button", { name: "Change chunking" }),
	).not.toBeInTheDocument();
});

test("links the chunk stage to the index builder screen", async () => {
	renderInspector();

	await userEvent.click(screen.getByRole("button", { name: "Chunking" }));

	expect(screen.getByRole("link", { name: "Change chunking" })).toHaveAttribute(
		"href",
		"/knowledge-bases/new-index?knowledgeBaseId=support-tickets",
	);
});

test("deletes an index after a second click and reports it", async () => {
	const props = renderInspector();

	await userEvent.click(screen.getByRole("button", { name: "Build index" }));
	const table = screen.getByRole("table", {
		name: "Indexes of support-tickets",
	});
	await userEvent.click(
		within(table).getByRole("button", { name: "Delete semantic-p95" }),
	);
	expect(props.onDeleteIndexes).not.toHaveBeenCalled();
	await userEvent.click(
		within(table).getByRole("button", { name: "Delete for good" }),
	);

	expect(props.onDeleteIndexes).toHaveBeenCalledWith([indexes[1]]);
	expect(
		await screen.findByText("Deleted index semantic-p95."),
	).toBeInTheDocument();
});

test("shows the backend message when deleting an index fails", async () => {
	renderInspector({
		onDeleteIndexes: vi.fn(async () => {
			throw new ApiError("The vector store is unreachable.", 503);
		}),
	});

	await userEvent.click(screen.getByRole("button", { name: "Build index" }));
	const table = screen.getByRole("table", {
		name: "Indexes of support-tickets",
	});
	await userEvent.click(
		within(table).getByRole("button", { name: "Delete semantic-p95" }),
	);
	await userEvent.click(
		within(table).getByRole("button", { name: "Delete for good" }),
	);

	expect(
		await screen.findByText("The vector store is unreachable."),
	).toBeInTheDocument();
});

test("keeps the id beside the name, which the drawer title shows", () => {
	renderInspector();

	expect(screen.getByText("support-tickets")).toBeInTheDocument();
	expect(
		screen.getByText("Tickets exported from the help desk."),
	).toBeInTheDocument();
});

test("offers no details editing for a built-in knowledge base", () => {
	renderInspector({
		knowledgeBase: { ...knowledgeBase, name: null, origin: "built_in" },
	});

	expect(screen.queryByText("support-tickets")).not.toBeInTheDocument();
	expect(
		screen.queryByRole("button", { name: "Edit details" }),
	).not.toBeInTheDocument();
});

test("saves edited details and reports it", async () => {
	updateDetails.mutateAsync.mockClear();
	renderInspector();

	await userEvent.click(screen.getByRole("button", { name: "Edit details" }));
	const name = screen.getByRole("textbox", { name: "Name" });
	await userEvent.clear(name);
	await userEvent.type(name, "  Help desk  ");
	await userEvent.clear(screen.getByRole("textbox", { name: "Description" }));
	await userEvent.click(
		screen.getByRole("combobox", { name: "Text language" }),
	);
	await userEvent.click(screen.getByRole("option", { name: "Spanish" }));
	await userEvent.click(screen.getByRole("button", { name: "Save details" }));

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
	expect(
		screen.queryByRole("textbox", { name: "Name" }),
	).not.toBeInTheDocument();
});

test("refuses to save a blank name", async () => {
	updateDetails.mutateAsync.mockClear();
	renderInspector();

	await userEvent.click(screen.getByRole("button", { name: "Edit details" }));
	await userEvent.clear(screen.getByRole("textbox", { name: "Name" }));
	await userEvent.click(screen.getByRole("button", { name: "Save details" }));

	expect(
		screen.getByText("Name the knowledge base first."),
	).toBeInTheDocument();
	expect(updateDetails.mutateAsync).not.toHaveBeenCalled();
});

const indexesWithReadyVariant: IndexInfo[] = [
	...indexes,
	{
		index_id: "recursive-800-100",
		knowledge_base_id: "support-tickets",
		is_default: false,
		status: "ready",
		chunks: 4100,
		chunker: "recursive",
		embedding_model: "text-embedding-3-small",
	},
];

async function openIndexesTable() {
	await userEvent.click(screen.getByRole("button", { name: "Build index" }));
	return screen.getByRole("table", { name: "Indexes of support-tickets" });
}

test("makes a ready index the default and leaves failed ones alone", async () => {
	const props = renderInspector({ indexes: indexesWithReadyVariant });

	const table = await openIndexesTable();
	const [failedRow, readyRow] = within(table)
		.getAllByRole("row")
		.filter((row) =>
			within(row).queryByRole("button", { name: /^Delete [a-z]/ }),
		);
	expect(
		within(failedRow).getByRole("button", { name: "Make default" }),
	).toBeDisabled();
	await userEvent.click(
		within(readyRow).getByRole("button", { name: "Make default" }),
	);

	expect(props.onMakeDefaultIndex).toHaveBeenCalledWith(
		indexesWithReadyVariant[2],
	);
	expect(
		await screen.findByText(
			"recursive-800-100 is now the default index. The previous default is kept as its own index.",
		),
	).toBeInTheDocument();
});

test("shows the backend message when making an index the default fails", async () => {
	renderInspector({
		indexes: indexesWithReadyVariant,
		onMakeDefaultIndex: vi.fn(async () => {
			throw new ApiError("index recursive-800-100 is still building", 409);
		}),
	});

	const table = await openIndexesTable();
	const readyRow = within(table)
		.getAllByRole("row")
		.find((row) => within(row).queryByText("recursive-800-100"));
	if (!readyRow) throw new Error("the ready index row is missing");
	await userEvent.click(
		within(readyRow).getByRole("button", { name: "Make default" }),
	);

	expect(
		await screen.findByText("index recursive-800-100 is still building"),
	).toBeInTheDocument();
});
