import { expect, test } from "vitest";
import {
	gradeOf,
	helpersOf,
	listed,
	missedQuestions,
	type ReportCardCategory,
	weakSpotsOf,
} from "./category-report-card";
import type { QuestionRow } from "./question-inspector";

const question = (
	caseId: string,
	verdicts: QuestionRow["verdicts"],
): QuestionRow => ({
	caseId,
	question: caseId,
	category: "multi_hop",
	scores: {},
	verdicts,
});

const category: ReportCardCategory = {
	id: "multi_hop",
	questions: [
		question("1", { a: "correct", b: "wrong", c: "wrong" }),
		question("2", { a: "correct", b: "failed", c: "wrong" }),
	],
	cells: [
		{ contenderId: "a", grade: "strong", text: "2 of 2 right" },
		{ contenderId: "b", grade: "weak", text: "0 of 2 right" },
		{ contenderId: "c", grade: "weak", text: "0 of 2 right" },
	],
};

test("a share is graded on a fixed scale, in the direction of the metric", () => {
	const share = { direction: "higher", isShare: true } as const;
	expect(gradeOf(0.8, 0.9, share)).toBe("strong");
	expect(gradeOf(0.5, 0.9, share)).toBe("mixed");
	expect(gradeOf(0.49, 0.49, share)).toBe("weak");
	expect(gradeOf(null, 0.9, share)).toBe("none");
	expect(gradeOf(0.1, 0.1, { direction: "lower", isShare: true })).toBe(
		"strong",
	);
});

test("a time is graded against the fastest of its category", () => {
	const time = { direction: "lower", isShare: false } as const;
	expect(gradeOf(1200, 1000, time)).toBe("strong");
	expect(gradeOf(2000, 1000, time)).toBe("mixed");
	expect(gradeOf(2001, 1000, time)).toBe("weak");
	expect(gradeOf(0, 0, time)).toBe("strong");
});

test("a weak cell opens on the questions it missed and who got them right", () => {
	const missed = missedQuestions(category, "b");

	expect(missed.map((row) => row.caseId)).toEqual(["1", "2"]);
	expect(helpersOf(missed, ["a", "b", "c"], "b")).toEqual(["a"]);
	expect(weakSpotsOf([category])).toEqual([
		{ contenderId: "b", categoryIds: ["multi_hop"] },
		{ contenderId: "c", categoryIds: ["multi_hop"] },
	]);
});

test("a list of names reads as a sentence", () => {
	expect([listed([]), listed(["a"]), listed(["a", "b", "c"])]).toEqual([
		"",
		"a",
		"a, b and c",
	]);
});

test("a question that waits for its answer is not counted as missed", () => {
	const running: ReportCardCategory = {
		...category,
		questions: [
			question("1", { a: "wrong" }),
			question("2", { a: "pending" }),
			question("3", {}),
		],
	};
	expect(missedQuestions(running, "a").map((row) => row.caseId)).toEqual(["1"]);
});
