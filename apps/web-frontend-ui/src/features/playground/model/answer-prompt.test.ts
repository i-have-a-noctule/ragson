import { describe, expect, it } from "vitest";
import { ANSWER_INSTRUCTION, buildAnswerPrompt } from "./answer-prompt";

describe("buildAnswerPrompt", () => {
	it("opens with the run's local date, then the instruction and the question", () => {
		const prompt = buildAnswerPrompt(
			"What is RAG?",
			[],
			new Date(2026, 2, 5, 23),
		);

		expect(prompt).toBe(
			`Today's date: 5 March 2026.\n\n${ANSWER_INSTRUCTION}\n\nQuestion: What is RAG?\n\nPassages:\n`,
		);
	});
});
