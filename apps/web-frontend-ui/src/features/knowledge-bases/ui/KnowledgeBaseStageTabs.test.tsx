import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { ApiError } from "@/shared/api/errors";

import type { KnowledgeBasesByStage } from "../model/knowledge-base-stages";
import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import { DefaultIndexChooser } from "./DefaultIndexChooser";
import { KnowledgeBaseStageTabs } from "./KnowledgeBaseStageTabs";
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
		status: "ready",
		chunks: 9120,
		chunker: "fixed_size",
	},
	{
		index_id: "semantic-p95",
		knowledge_base_id: "support-tickets",
		is_default: false,
		status: "ready",
		chunks: 7400,
		chunker: "semantic",
	},
];

const staged = { knowledgeBase, indexes, state: "ready" as const };
const groups: KnowledgeBasesByStage = {
	ready: [staged],
	in_progress: [],
	attention: [],
};

test("shows the default index on the ready row and opens its picker", async () => {
	const onOpenDefaultIndex = vi.fn();
	render(
		<WithRouter>
			<KnowledgeBaseStageTabs
				groups={groups}
				stage="ready"
				isLoadingIndexes={false}
				onStageChange={vi.fn()}
				onDelete={vi.fn(async () => {})}
				onOpenDefaultIndex={onOpenDefaultIndex}
			/>
		</WithRouter>,
	);

	const picker = screen.getByRole("button", {
		name: /Change the default index of Support tickets/,
	});
	expect(picker).toHaveTextContent("default");
	expect(screen.getByRole("tab", { name: /Ready to search/ })).toHaveAttribute(
		"aria-selected",
		"true",
	);

	await userEvent.click(picker);
	expect(onOpenDefaultIndex).toHaveBeenCalledWith("support-tickets");
});

test("says what will show on a tab with no knowledge base", () => {
	render(
		<WithRouter>
			<KnowledgeBaseStageTabs
				groups={groups}
				stage="attention"
				isLoadingIndexes={false}
				onStageChange={vi.fn()}
				onDelete={vi.fn(async () => {})}
				onOpenDefaultIndex={vi.fn()}
			/>
		</WithRouter>,
	);

	expect(screen.getByText("Nothing needs attention")).toBeInTheDocument();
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
