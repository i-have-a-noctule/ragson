import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Benchmark } from "@/features/benchmarks";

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
				benchmarks={[]}
				offers={[]}
				tableStatus="success"
				onRetry={vi.fn()}
				filters={{ status: undefined, origin: undefined }}
				onFiltersChange={vi.fn()}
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
	const onFiltersChange = vi.fn();
	render(
		<WithRouter>
			<KnowledgeBaseTable
				staged={[staged]}
				benchmarks={[]}
				offers={[]}
				tableStatus="success"
				onRetry={vi.fn()}
				filters={{ status: "attention", origin: undefined }}
				onFiltersChange={onFiltersChange}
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
	expect(onFiltersChange).toHaveBeenCalledWith({
		status: undefined,
		origin: undefined,
	});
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

const framesOffer: Benchmark = {
	benchmark_id: "frames",
	knowledge_base_id: "benchmark_frames_offer",
	title: "FRAMES offer",
	description: "",
	license: "Apache 2.0",
	attribution: "",
	source_url: "",
	documentation_url: "https://arxiv.org/abs/2409.12941",
	repository_id: "",
	revision: "",
	document_count: 2474,
	case_count: 824,
	approximate_tokens: 21_000_000,
	download_bytes: 41_000_000,
	installed: false,
	install: null,
};

test("tags a benchmark and offers Build index while it has no index", () => {
	const benchmark = {
		knowledgeBase: {
			...knowledgeBase,
			id: "benchmark_frames",
			name: "FRAMES",
			origin: "benchmark" as const,
			ingested: false,
		},
		indexes: [],
		state: "not_indexed" as const,
	};
	render(
		<WithRouter>
			<KnowledgeBaseTable
				staged={[staged, benchmark]}
				benchmarks={[]}
				offers={[framesOffer]}
				tableStatus="success"
				onRetry={vi.fn()}
				filters={{ status: undefined, origin: "benchmarks" }}
				onFiltersChange={vi.fn()}
				onDelete={vi.fn(async () => {})}
				onOpenDefaultIndex={vi.fn()}
			/>
		</WithRouter>,
	);

	expect(screen.getAllByText("Benchmark")).toHaveLength(2);
	expect(screen.queryByText("Support tickets")).not.toBeInTheDocument();
	expect(
		screen.getByText("No index yet. Build one to run experiments."),
	).toBeInTheDocument();
	expect(screen.getByText("Not installed")).toBeInTheDocument();
	expect(screen.getByRole("link", { name: "Install" })).toHaveAttribute(
		"href",
		"/knowledge-bases/benchmarks/frames",
	);
	expect(screen.getByRole("link", { name: "Build index" })).toHaveAttribute(
		"href",
		"/knowledge-bases/new-index?knowledgeBaseId=benchmark_frames",
	);
});
