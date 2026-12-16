import { expect, test } from "vitest";

import { readChunkingDraft } from "./chunking-draft";
import { type CreationSetup, EMPTY_SETUP } from "./creation-steps";
import {
	CHOOSE_EMBEDDING_MODEL_MESSAGE,
	CHOOSE_LANGUAGE_MODEL_MESSAGE,
	CHOOSE_ORGANISER_MESSAGE,
	chunkingReadiness,
	DEFAULT_INDEX_NEEDS_DEFAULT_STORE_MESSAGE,
	detailsReadiness,
	embeddingReadiness,
	firstUnready,
	NAME_FIRST_MESSAGE,
	NO_VECTOR_STORE_MESSAGE,
	organiseReadiness,
	READY,
	sourceReadiness,
	vectorStoreReadiness,
} from "./step-readiness";

const document = new File(["# Leave"], "leave.md", { type: "text/markdown" });
const archive = new File(["zip"], "bundle.zip", { type: "application/zip" });

const setupWith = (overrides: Partial<CreationSetup>): CreationSetup => ({
	...EMPTY_SETUP,
	source: "documents",
	...overrides,
});

test("the coding agent choice needs no name and no file", () => {
	expect(
		sourceReadiness({
			setup: EMPTY_SETUP,
			isAddingToExisting: false,
			idProblem: null,
		}),
	).toEqual(READY);
});

test("a new knowledge base needs a name before anything else", () => {
	expect(
		sourceReadiness({
			setup: setupWith({ documents: [document] }),
			isAddingToExisting: false,
			idProblem: null,
		}),
	).toEqual({ ready: false, reason: NAME_FIRST_MESSAGE });
});

test("adding documents to an existing knowledge base needs no name", () => {
	expect(
		sourceReadiness({
			setup: setupWith({ documents: [document] }),
			isAddingToExisting: true,
			idProblem: null,
		}),
	).toEqual(READY);
});

test("a taken id blocks the source step", () => {
	expect(
		sourceReadiness({
			setup: setupWith({ name: "Handbook", documents: [document] }),
			isAddingToExisting: false,
			idProblem: "handbook already exists.",
		}),
	).toEqual({ ready: false, reason: "handbook already exists." });
});

test("a file the server cannot read blocks the source step and is named", () => {
	expect(
		sourceReadiness({
			setup: setupWith({ name: "Handbook", documents: [document] }),
			isAddingToExisting: false,
			idProblem: null,
			unsupportedFileNames: ["orders.mdb"],
		}),
	).toEqual({
		ready: false,
		reason: "Remove the files the server cannot read: orders.mdb.",
	});
});

test("the source step names the missing documents or bundle", () => {
	expect(
		sourceReadiness({
			setup: setupWith({ name: "Handbook" }),
			isAddingToExisting: false,
			idProblem: null,
		}),
	).toEqual({ ready: false, reason: "Add at least one document." });
	expect(
		sourceReadiness({
			setup: setupWith({ name: "Handbook", source: "okf_bundle" }),
			isAddingToExisting: false,
			idProblem: null,
		}),
	).toEqual({ ready: false, reason: "Add a .zip file or choose a folder." });
});

test("a named source with files is ready", () => {
	expect(
		sourceReadiness({
			setup: setupWith({
				name: "Handbook",
				source: "okf_bundle",
				bundle: [archive],
			}),
			isAddingToExisting: false,
			idProblem: null,
		}),
	).toEqual(READY);
});

test("organising waits for a chosen organiser", () => {
	expect(organiseReadiness(null)).toEqual({
		ready: false,
		reason: CHOOSE_ORGANISER_MESSAGE,
	});
	expect(organiseReadiness("semantic_topic")).toEqual(READY);
});

test("the agent needs a model, or the server default", () => {
	expect(organiseReadiness("agentic", null)).toEqual(READY);
	expect(
		organiseReadiness("agentic", {
			connection_id: "env:openai",
			model: "gpt-6",
		}),
	).toEqual(READY);
	expect(
		organiseReadiness("agentic", { connection_id: "env:openai", model: " " }),
	).toEqual({ ready: false, reason: CHOOSE_LANGUAGE_MODEL_MESSAGE });
	expect(
		organiseReadiness("semantic_topic", {
			connection_id: "env:openai",
			model: "",
		}),
	).toEqual(READY);
});

test("chunking readiness carries the draft's problem", () => {
	expect(
		chunkingReadiness(
			readChunkingDraft(
				"recursive",
				[
					{
						name: "chunk_size",
						title: "Chunk size",
						description: "",
						type: "integer",
						default: 1000,
						minimum: 100,
						maximum: 8000,
						exclusive_minimum: null,
						at_least_parameter: null,
						recommended_range: "",
						sources: [],
						options: [],
					},
				],
				{ chunk_size: "" },
				false,
			),
		),
	).toMatchObject({ ready: false });
	expect(
		chunkingReadiness(readChunkingDraft("whole_doc", [], {}, false)),
	).toEqual(READY);
});

test("a chosen embedding connection needs a model", () => {
	expect(embeddingReadiness(null)).toEqual(READY);
	expect(embeddingReadiness({ connection_id: "openai", model: " " })).toEqual({
		ready: false,
		reason: CHOOSE_EMBEDDING_MODEL_MESSAGE,
	});
	expect(
		embeddingReadiness({
			connection_id: "openai",
			model: "text-embedding-3-small",
		}),
	).toEqual(READY);
});

test("details need a non-blank name", () => {
	expect(detailsReadiness("  ")).toEqual({
		ready: false,
		reason: NAME_FIRST_MESSAGE,
	});
	expect(detailsReadiness("Handbook")).toEqual(READY);
});

test("the first unready check wins", () => {
	expect(
		firstUnready(READY, organiseReadiness(null), detailsReadiness("")),
	).toEqual({ ready: false, reason: CHOOSE_ORGANISER_MESSAGE });
	expect(firstUnready(READY, READY)).toEqual(READY);
});

test("a new index needs a working vector store, and the default index the default store", () => {
	const newIndexIn = (isDefaultStore: boolean) =>
		vectorStoreReadiness({
			workingStoreCount: 2,
			isDefaultStore,
			isReplacingDefault: false,
		});
	expect(newIndexIn(false)).toEqual(READY);
	expect(newIndexIn(true)).toEqual(READY);
	expect(
		vectorStoreReadiness({
			workingStoreCount: 2,
			isDefaultStore: false,
			isReplacingDefault: true,
		}),
	).toEqual({
		ready: false,
		reason: DEFAULT_INDEX_NEEDS_DEFAULT_STORE_MESSAGE,
	});
	expect(
		vectorStoreReadiness({
			workingStoreCount: 0,
			isDefaultStore: true,
			isReplacingDefault: false,
		}),
	).toEqual({ ready: false, reason: NO_VECTOR_STORE_MESSAGE });
	expect(
		vectorStoreReadiness({
			workingStoreCount: null,
			isDefaultStore: true,
			isReplacingDefault: true,
		}),
	).toEqual(READY);
});
