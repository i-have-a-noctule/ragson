import type { RetrievedChunk } from "./playground-types";

// Mirrors AnswerPrompt in packages/rag-sdk/src/rag_sdk/strategies/prompts.py, which the API does not echo back.
// Keep both in sync: `pnpm check:prompt` diffs this against the Python.

export const ANSWER_INSTRUCTION = `You answer questions using ONLY the numbered passages provided.
Rules:
- Cite the passage's concept path in brackets, like [concepts/hybrid.md], for every claim you use.
- Reply in the same language as the question.
- If the passages are insufficient to answer, say so explicitly.`;

export const MAX_ANSWER_PASSAGE_CHARS = 1500;

// Matches Prompt.current_date: "5 March 2026", in local time like the server's datetime.now().
function promptDate(date: Date): string {
	const month = date.toLocaleString("en-US", { month: "long" });
	return `${date.getDate()} ${month} ${date.getFullYear()}`;
}

export function buildAnswerPrompt(
	query: string,
	chunks: RetrievedChunk[],
	date: Date,
): string {
	const passages = chunks.map((chunk, index) => {
		const { trust_tier: trustTier, status } = chunk.concept;
		// Python slices by code point; Array.from does too, String#slice would not.
		const text = Array.from(chunk.text)
			.slice(0, MAX_ANSWER_PASSAGE_CHARS)
			.join("");
		return `${index + 1}. (${chunk.concept_path}) trust=${trustTier} status=${status}\n${text}`;
	});
	return `Today's date: ${promptDate(date)}.\n\n${ANSWER_INSTRUCTION}\n\nQuestion: ${query}\n\nPassages:\n${passages.join("\n\n")}`;
}
