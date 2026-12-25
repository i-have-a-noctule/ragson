import { expect, test } from "vitest";

import {
	creationSteps,
	currentCreationStep,
	EMPTY_SETUP,
	knowledgeBaseAgentPrompt,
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
	expect(steps.map((step) => step.state)).toEqual(["done", "done", "current"]);
	expect(steps[0].summary).toBe("Documents, 3 files");
	expect(steps[2].label).toBe("Review and publish");
	expect(steps.map((step) => step.number)).toEqual([1, 2, 3]);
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

test("a draft is reviewed, and before any draft the setup step is current", () => {
	expect(currentCreationStep({ hasDraft: true, setupStep: "organise" })).toBe(
		"review",
	);
	expect(currentCreationStep({ hasDraft: false, setupStep: "organise" })).toBe(
		"organise",
	);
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
			setup: {
				...EMPTY_SETUP,
				source: "documents",
				documents,
				composer: "semantic_topic",
			},
			draft: undefined,
			publishedKnowledgeBase: null,
		}),
	).toEqual({ source: "Documents, 2 files", organise: "Local clustering" });
});

test("a draft names its organiser model and its bundle", () => {
	const summaries = stepSummaries({
		setup: EMPTY_SETUP,
		draft: {
			...draftWith("ready", ["topics/a.md"]),
			language_model: { connection_id: "openrouter", model: "gpt-4.1-mini" },
		},
		publishedKnowledgeBase: null,
	});
	expect(summaries.organise).toBe("Agentic, gpt-4.1-mini");
	expect(summaries.review).toBe("1 folder, 1 file");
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
	});
	expect(summaries.organise).toBe("Organised into concepts");
	expect(summaries.review).toBe("Published");
});

test("the coding agent keeps a typed name and asks for one otherwise", () => {
	const named = knowledgeBaseAgentPrompt("  Refund policies ");
	expect(named).toContain("(its build-knowledge-base action)");
	expect(named).toContain("- Knowledge base name: Refund policies");
	expect(named).not.toContain("- The knowledge base name");
	expect(knowledgeBaseAgentPrompt(" ")).toContain("- The knowledge base name");
});
