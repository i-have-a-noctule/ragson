/*
 * What leaves the machine, part by part. Each part of a pipeline runs here or at a service, and only a part
 * at a service sends something out. The facts are those of "Your data, your machine" in the README.
 */
import type { IconName } from "../icons/icon-drawings";
import type { LogoKey } from "./logos";

export interface FlowPart {
	id: string;
	name: string;
	icon: IconName;
	here: { label: string; logo?: LogoKey; needs?: string };
	service: { label: string; logo: LogoKey };
	/** What crosses the line: short on the beam, and in words. */
	short: string;
	sends: string;
}

/** In the order in which a document, then a question, meets them. */
export const FLOW_PARTS: readonly FlowPart[] = [
	{ id: "parser", name: "Document parser", icon: "document", here: { label: "Docling" }, service: { label: "Mistral OCR", logo: "mistral" }, short: "Pages", sends: "Sends the pages you parse with it" },
	{ id: "embeddings", name: "Embeddings", icon: "graph", here: { label: "BGE-M3", logo: "baai" }, service: { label: "OpenAI", logo: "openai" }, short: "Chunks and questions", sends: "Sends the text of each chunk and question" },
	{ id: "store", name: "Vector store", icon: "database", here: { label: "Qdrant", logo: "qdrant" }, service: { label: "Pinecone", logo: "pinecone" }, short: "The index", sends: "Sends the index, with the text of its chunks" },
	{ id: "rerank", name: "Reranker", icon: "rank", here: { label: "BGE reranker", logo: "baai" }, service: { label: "Cohere", logo: "cohere" }, short: "Question and candidates", sends: "Sends the question and the passages found" },
	{ id: "answers", name: "Answers", icon: "answer", here: { label: "Ollama", logo: "ollama" }, service: { label: "Anthropic", logo: "anthropic" }, short: "Question and passages", sends: "Sends the question and the passages it reads" },
	{ id: "judge", name: "Judge", icon: "scale", here: { label: "Your model server", needs: "Needs an OpenAI-compatible server" }, service: { label: "Jev", logo: "jev" }, short: "Answers to score", sends: "Sends the question and both answers" },
];

/** What never leaves, whatever the visitor picks. */
export const ALWAYS_HERE: readonly { label: string; icon: IconName }[] = [
	{ label: "Original files", icon: "document" },
	{ label: "Test sets, results", icon: "flask" },
	{ label: "Saved API keys", icon: "shield" },
];

/** A common first setup: hosted models, and the rest on the machine. */
export const FIRST_SERVICES: readonly string[] = ["embeddings", "answers", "judge"];
