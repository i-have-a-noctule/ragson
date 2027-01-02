/*
 * Where each part of a pipeline runs: on the machine or at a hosted service. Both are full ways to use Ragson,
 * and only a hosted part sends something out. The facts are those of "Your data, your machine" in the README,
 * and the model counts are those of the local model catalog of the server.
 */
import type { IconName } from "../icons/icon-drawings";
import type { LogoKey } from "./logos";

export type Side = "local" | "hosted";
interface Place {
	label: string;
	logo?: LogoKey;
	/** What the visitor needs here (local), or what leaves the machine (hosted). */
	note: string;
	/** The words on the line of the scene. */
	line: string;
}
export interface FlowPart {
	id: string;
	name: string;
	/** The kind of model behind the part, as the console names it. */
	kind?: string;
	icon: IconName;
	local: Place;
	hosted: Place;
}

/** In the order in which a document, then a question, meets them. */
export const FLOW_PARTS: readonly FlowPart[] = [
	{
		id: "parser",
		name: "Document parser",
		icon: "document",
		local: { label: "Docling", note: "Runs in Docker, no key", line: "Docling" },
		hosted: { label: "Mistral OCR", logo: "mistral", note: "Sends the pages you parse with it", line: "Pages" },
	},
	{
		id: "embeddings",
		name: "Embeddings",
		icon: "graph",
		local: { label: "BGE-M3", logo: "baai", note: "One of 11 models to download, no key", line: "BGE-M3" },
		hosted: { label: "OpenAI", logo: "openai", note: "Sends the text of each chunk and question", line: "Chunks and questions" },
	},
	{
		id: "store",
		name: "Vector store",
		icon: "database",
		local: { label: "Qdrant", logo: "qdrant", note: "Runs in Docker, no key", line: "Qdrant" },
		hosted: { label: "Pinecone", logo: "pinecone", note: "Sends the index, with the text of its chunks", line: "The index" },
	},
	{
		id: "rerank",
		name: "Reranker",
		icon: "rank",
		local: { label: "BGE reranker", logo: "baai", note: "One of 3 models to download, no key", line: "BGE reranker" },
		hosted: { label: "Cohere", logo: "cohere", note: "Sends the question and the search results", line: "Question and results" },
	},
	{
		id: "answers",
		name: "Answers",
		kind: "LLM",
		icon: "answer",
		local: { label: "Ollama", logo: "ollama", note: "Any LLM you pulled into Ollama, no key", line: "Your LLM in Ollama" },
		hosted: { label: "ChatGPT Sub", logo: "chatgptSubscription", note: "Your subscription, no API key. Sends the question and passages", line: "Question and passages" },
	},
	{
		id: "judge",
		name: "Judge",
		kind: "Decision model",
		icon: "scale",
		local: { label: "Your server", note: "A decision model on an OpenAI-compatible server", line: "Your decision model" },
		hosted: { label: "Jev", logo: "jev", note: "Sends the question, both answers and the passages", line: "Answers and passages" },
	},
];

/** What stays on the machine, whatever the visitor picks. */
export const ALWAYS_HERE: readonly { label: string; icon: IconName }[] = [
	{ label: "Original files", icon: "document" },
	{ label: "Test sets, results", icon: "flask" },
	{ label: "Saved API keys", icon: "shield" },
];

/** The ways to start. The first one opens the scene, because a visitor expects the last one. */
export const WAYS: readonly { id: string; label: string; icon: IconName; text: string; hosted: readonly string[] }[] = [
	{ id: "local", label: "Local models", icon: "server", text: "No API key. Nothing leaves your machine.", hosted: [] },
	{ id: "mix", label: "Mix both", icon: "arrow-left-right", text: "Choose local or hosted for each part.", hosted: ["answers", "judge"] },
	{ id: "hosted", label: "Hosted models", icon: "cloud", text: "The quickest start, with API keys or ChatGPT.", hosted: ["embeddings", "rerank", "answers", "judge"] },
];
