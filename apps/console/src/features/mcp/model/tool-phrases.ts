import type { AgentCall, RecordKind, RecordMention } from "./agent-activity";

/**
 * The sentences of one tool. `failed` is the base verb phrase that follows "Couldn't".
 * `waiting` reads while the call waits on its job; `finished` once that job ended.
 */
interface ToolPhrase {
	running: string;
	done: string;
	failed: string;
	waiting?: string;
	finished?: string;
}

// {kb} is a name, else "a knowledge base"; {the kb} is "the knowledge base <name>", else
// "a knowledge base". {records} names what a delete removes.
export const TOOL_PHRASES: Readonly<Record<string, ToolPhrase>> = {
	get_status: {
		running: "Checking that Ragson is ready",
		done: "Checked that Ragson is ready",
		failed: "check that Ragson is ready",
	},
	upload_documents: {
		running: "Uploading documents to {kb}",
		done: "Uploaded documents to {kb}",
		failed: "upload documents to {kb}",
	},
	get_knowledge_base: {
		running: "Reading {the kb}",
		done: "Read {the kb}",
		failed: "read {the kb}",
	},
	preview_chunking: {
		running: "Previewing the chunks of {kb}",
		done: "Previewed the chunks of {kb}",
		failed: "preview the chunks of {kb}",
	},
	build_index: {
		running: "Building an index of {kb}",
		waiting: "Waiting for the index build of {kb}",
		done: "Started an index build of {kb}",
		finished: "Built an index of {kb}",
		failed: "build an index of {kb}",
	},
	get_entity_graph_batch: {
		running: "Taking chunks to read for the entity graph of {kb}",
		done: "Took chunks for the entity graph of {kb}",
		failed: "take chunks for the entity graph of {kb}",
	},
	save_entity_graph_batch: {
		running: "Saving the facts found in {kb}",
		done: "Saved the facts found in {kb}",
		failed: "save the facts found in {kb}",
	},
	build_entity_graph: {
		running: "Building the entity graph of {kb}",
		waiting: "Waiting for the entity graph of {kb}",
		done: "Started the entity graph of {kb}",
		finished: "Built the entity graph of {kb}",
		failed: "build the entity graph of {kb}",
	},
	create_testset: {
		running: "Writing a test set for {kb}",
		waiting: "Waiting for the test set of {kb}",
		done: "Wrote a test set for {kb}",
		failed: "write a test set for {kb}",
	},
	get_testset: {
		running: "Reading {the testset}",
		waiting: "Waiting for the test set of {kb}",
		done: "Read {the testset}",
		failed: "read {the testset}",
	},
	edit_testset: {
		running: "Editing {the testset}",
		done: "Edited {the testset}",
		failed: "edit {the testset}",
	},
	create_experiment: {
		running: "Starting an experiment on {testset}",
		waiting: "Waiting for the results of {experiment}",
		done: "Started {the experiment}",
		finished: "Ran {the experiment}",
		failed: "start an experiment on {testset}",
	},
	get_experiment: {
		running: "Reading {the experiment}",
		waiting: "Waiting for the results of {experiment}",
		done: "Read {the experiment}",
		failed: "read {the experiment}",
	},
	rescore_experiment: {
		running: "Re-scoring {the experiment}",
		waiting: "Waiting for the re-score of {experiment}",
		done: "Started a re-score of {experiment}",
		finished: "Re-scored {the experiment}",
		failed: "re-score {the experiment}",
	},
	cancel_experiment: {
		running: "Cancelling {the experiment}",
		done: "Cancelled {the experiment}",
		failed: "cancel {the experiment}",
	},
	ask_question: {
		running: "Asking {kb} a question",
		done: "Asked {kb} a question",
		failed: "ask {kb} a question",
	},
	save_evaluator: {
		running: "Saving {the evaluator}",
		done: "Saved {the evaluator}",
		failed: "save {the evaluator}",
	},
	delete: {
		running: "Deleting {records}",
		done: "Deleted {records}",
		failed: "delete {records}",
	},
};

const UNKNOWN_TOOL_PHRASE: ToolPhrase = {
	running: "Using a Ragson tool",
	done: "Used a Ragson tool",
	failed: "use a Ragson tool",
};

const RECORD_NOUNS: Record<RecordKind, { singular: string; plural: string }> = {
	knowledge_base: { singular: "knowledge base", plural: "knowledge bases" },
	index: { singular: "index", plural: "indexes" },
	testset: { singular: "test set", plural: "test sets" },
	testset_generation: { singular: "test set", plural: "test sets" },
	experiment: { singular: "experiment", plural: "experiments" },
	evaluator: { singular: "evaluator", plural: "evaluators" },
};

const TOKEN_KINDS: Readonly<Record<string, RecordKind>> = {
	kb: "knowledge_base",
	testset: "testset",
	experiment: "experiment",
	evaluator: "evaluator",
};

const RECORD_TOKEN = /\{(the )?(kb|testset|experiment|evaluator)\}/g;
const RECORDS_TOKEN = "{records}";
const NAMED_RECORDS_SHOWN = 2;

const articleOf = (noun: string) => (/^[aeiou]/.test(noun) ? "an" : "a");

const unnamedRecord = (kind: RecordKind) =>
	`${articleOf(RECORD_NOUNS[kind].singular)} ${RECORD_NOUNS[kind].singular}`;

function recordText(
	records: readonly RecordMention[],
	kind: RecordKind,
	withNoun: boolean,
): string {
	const name = records.find((record) => record.kind === kind)?.name;
	if (!name) return unnamedRecord(kind);
	return withNoun ? `the ${RECORD_NOUNS[kind].singular} ${name}` : name;
}

/** What a delete removes: an index delete also names its knowledge base, which stays. */
function deletedRecords(
	records: readonly RecordMention[],
): readonly RecordMention[] {
	const removesIndexes = records.some((record) => record.kind === "index");
	return removesIndexes
		? records.filter((record) => record.kind === "index")
		: records;
}

function unnamedText(records: readonly RecordMention[]): string {
	const countsByKind = new Map<RecordKind, number>();
	for (const record of records)
		countsByKind.set(record.kind, (countsByKind.get(record.kind) ?? 0) + 1);
	return [...countsByKind]
		.map(([kind, count]) =>
			count === 1
				? unnamedRecord(kind)
				: `${count} ${RECORD_NOUNS[kind].plural}`,
		)
		.join(" and ");
}

/** Up to two names, then "and N more"; with no name, the records count by their kind. */
export function recordsText(records: readonly RecordMention[]): string {
	const deleted = deletedRecords(records);
	const names = deleted.flatMap((record) => (record.name ? [record.name] : []));
	if (deleted.length === 0) return "records";
	if (names.length === 0) return unnamedText(deleted);
	const shownNames = names.slice(0, NAMED_RECORDS_SHOWN);
	const moreCount = deleted.length - shownNames.length;
	if (moreCount === 0) return shownNames.join(" and ");
	return `${shownNames.join(", ")} and ${moreCount} more`;
}

function filled(template: string, records: readonly RecordMention[]): string {
	return template
		.replace(RECORDS_TOKEN, () => recordsText(records))
		.replace(RECORD_TOKEN, (_token, the: string | undefined, token: string) =>
			recordText(records, TOKEN_KINDS[token], the !== undefined),
		);
}

function templateOf(phrase: ToolPhrase, call: AgentCall): string {
	switch (call.state) {
		case "running":
			return phrase.running;
		case "waiting":
			return phrase.waiting ?? phrase.running;
		case "done":
			return call.waited_on_job
				? (phrase.finished ?? phrase.done)
				: phrase.done;
		case "failed":
			return `Couldn't ${phrase.failed}`;
	}
}

/** The call as a plain sentence: its tool, its state and the names of its records. */
export function callSentence(call: AgentCall): string {
	const phrase = TOOL_PHRASES[call.tool] ?? UNKNOWN_TOOL_PHRASE;
	return filled(templateOf(phrase, call), call.records);
}

/** The sentence of a job that the agent checks again and again. */
export function waitingSentence(call: AgentCall): string {
	return callSentence({ ...call, state: "waiting" });
}
