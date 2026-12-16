import { expect, test } from "vitest";

import {
	creationSteps,
	currentCreationStep,
	EMPTY_SETUP,
	organiseSummary,
	reviewSummary,
	sourceSummary,
	stepSummaries,
} from "./creation-steps";
import type { KnowledgeBaseDraft } from "./knowledge-base-draft-types";

test("steps before the current one are done and later ones upcoming", () => {
	const steps = creationSteps({
		current: "review",
		organiseSkipReason: null,
		summaries: { source: "Documents, 3 files" },
	});
	expect(steps.map((step) => step.state)).toEqual([
		"done",
		"done",
		"current",
		"upcoming",
		"upcoming",
	]);
	expect(steps[0].summary).toBe("Documents, 3 files");
	expect(steps[3].summary).toBe("Not chosen yet");
	expect(steps.map((step) => step.number)).toEqual([1, 2, 3, 4, 5]);
});

test("an imported bundle skips the organise step and says why", () => {
	const organise = creationSteps({
		current: "source",
		organiseSkipReason: "Already organised",
		summaries: { organise: "Agentic" },
	})[1];
	expect(organise).toMatchObject({
		state: "skipped",
		summary: "Already organised",
	});
});

test.each([
	[{ isPublished: true, hasChunking: false }, "chunking"],
	[{ isPublished: true, hasChunking: true }, "index"],
	[{ isPublished: false, hasChunking: false, hasDraft: true }, "review"],
] as const)("%o is the %s step", (input, step) => {
	expect(
		currentCreationStep({
			hasDraft: false,
			setupStep: "organise",
			...input,
		}),
	).toBe(step);
});

test("before any draft the setup step is current", () => {
	expect(
		currentCreationStep({
			isPublished: false,
			hasChunking: false,
			hasDraft: false,
			setupStep: "organise",
		}),
	).toBe("organise");
});

function draftWith(
	status: KnowledgeBaseDraft["status"],
	paths: string[],
): KnowledgeBaseDraft {
	return {
		knowledge_base_id: "wiki",
		title: "Wiki",
		mode: "create",
		composer: "agentic",
		status,
		started_at: "2026-10-21T00:00:00Z",
		files: [],
		findings: [],
		validators_run: [],
		log: [],
		ignored_files: [],
		usage: {
			prompt_tokens: 0,
			completion_tokens: 0,
			cached_prompt_tokens: 0,
			calls: 0,
		},
		tree: paths.map((path) => ({
			path,
			kind: path.endsWith("index.md") ? "index" : "asset",
			title: path,
			parsed: true,
			characters: 1,
		})),
	};
}

test("the review summary counts folders and files once ready", () => {
	expect(
		reviewSummary(
			draftWith("ready", [
				"index.md",
				"pumps/seal.md",
				"pumps/valve.md",
				"parts/list.md",
			]),
		),
	).toBe("2 folders, 3 files");
	expect(reviewSummary(draftWith("ready", ["index.md", "only.md"]))).toBe(
		"1 file",
	);
	expect(reviewSummary(draftWith("composing", []))).toBe("Building the bundle");
});

test("source and organise summaries name what was chosen", () => {
	expect(
		sourceSummary({ source: "documents", documentCount: 1, bundleLabel: null }),
	).toBe("Documents, 1 file");
	expect(
		sourceSummary({
			source: "okf_bundle",
			documentCount: 0,
			bundleLabel: "wiki.zip",
		}),
	).toBe("OKF bundle, wiki.zip");
	expect(organiseSummary("agentic", "gpt-4.1-mini")).toBe(
		"Agentic, gpt-4.1-mini",
	);
	expect(organiseSummary("hybrid_topic", null)).toBe("Keyword clustering");
});

test("before upload the summaries come from the setup", () => {
	const documents = [new File(["a"], "a.md"), new File(["b"], "b.pdf")];
	expect(
		stepSummaries({
			setup: { ...EMPTY_SETUP, documents, composer: "semantic_topic" },
			draft: undefined,
			publishedKnowledgeBase: null,
			chunking: null,
		}),
	).toEqual({ source: "Documents, 2 files", organise: "Local clustering" });
});

test("a draft names its organiser model and an index names its chunking", () => {
	const summaries = stepSummaries({
		setup: EMPTY_SETUP,
		draft: {
			...draftWith("ready", ["topics/a.md"]),
			language_model: { connection_id: "openrouter", model: "gpt-4.1-mini" },
		},
		publishedKnowledgeBase: null,
		chunking: {
			chunker: "whole_doc",
			include_breadcrumb: false,
			tabular_strategy: "table_profiles",
			chunk_context: "none",
		},
	});
	expect(summaries.organise).toBe("Agentic, gpt-4.1-mini");
	expect(summaries.review).toBe("1 folder, 1 file");
	expect(summaries.chunking).toBe("Whole document");
});

test("a published knowledge base reads as organised and published", () => {
	const summaries = stepSummaries({
		setup: EMPTY_SETUP,
		draft: undefined,
		publishedKnowledgeBase: {
			id: "general_example",
			name: null,
			description: null,
			origin: "uploaded",
			ingested: true,
			documents: 74,
			chunks: 150,
			embedding_model: null,
			last_ingested_at: null,
			last_ingestion_error: null,
			source_files: [],
			text_language: "english",
			preloaded: false,
		},
		chunking: null,
	});
	expect(summaries.organise).toBe("Organised into concepts");
	expect(summaries.review).toBe("Published");
});
