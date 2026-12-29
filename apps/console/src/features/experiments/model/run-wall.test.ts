import { expect, test } from "vitest";
import {
	difficultyGroupsOf,
	durationText,
	hardestFirst,
	isFirstRun,
	latestSharedQuestion,
	progressTitle,
	standingText,
	timeLeftMs,
	type WallPhase,
	type WallRow,
} from "./run-wall";

const rowOf = (contenderId: string, phases: WallPhase[]): WallRow => ({
	contenderId,
	phases,
	right: phases.filter((phase) => phase === "right").length,
	finished: phases.filter((phase) => phase !== "queued" && phase !== "running")
		.length,
});
const nameOf = (contenderId: string) => contenderId;

test("the newest question is the last one that every contender finished", () => {
	expect(
		latestSharedQuestion([
			rowOf("a", ["right", "wrong", "right"]),
			rowOf("b", ["right", "failed", "running"]),
		]),
	).toBe(1);
	expect(latestSharedQuestion([rowOf("a", ["queued", "queued"])])).toBe(0);
});

test("the hardest questions come first, and equal ones keep the test set order", () => {
	const rows = [
		rowOf("a", ["right", "wrong", "right", "wrong"]),
		rowOf("b", ["right", "wrong", "wrong", "failed"]),
	];

	expect(hardestFirst(rows)).toEqual([1, 3, 2, 0]);
	expect(difficultyGroupsOf(rows)).toEqual([
		{ right: 0, count: 2 },
		{ right: 1, count: 1 },
		{ right: 2, count: 1 },
	]);
});

test("nobody is ahead until enough questions are shared by every contender", () => {
	const finished = Array.from({ length: 10 }, (): WallPhase => "right");
	const waiting = Array.from({ length: 10 }, (): WallPhase => "queued");
	const early = [
		rowOf("a", [...finished.slice(0, 3), ...waiting]),
		rowOf("b", [...finished.slice(0, 3), ...waiting]),
	];
	const later = [
		rowOf("a", [...finished, ...waiting]),
		rowOf("b", ["wrong", ...finished.slice(1), ...waiting]),
	];

	expect(standingText(early, nameOf)).toBe(
		"Too early to say who is ahead: every contender finished 3 of 13 questions.",
	);
	expect(standingText(later, nameOf)).toBe(
		"a is ahead so far with 10 of 10 right. This can still change.",
	);
});

test("the title names the questions in progress", () => {
	expect(
		progressTitle([
			rowOf("a", ["right", "running", "queued"]),
			rowOf("b", ["right", "right", "running"]),
		]),
	).toBe("Answering questions 2 to 3 of 3");
	expect(progressTitle([rowOf("a", ["queued"])])).toBe(
		"Waiting for the first answers",
	);
});

test("the time left is unknown until a few runs finished", () => {
	expect(timeLeftMs(10_000, 4, 40)).toBeNull();
	expect(timeLeftMs(10_000, 10, 40)).toBe(30_000);
	expect([
		durationText(1),
		durationText(41_000),
		durationText(150_000),
	]).toEqual(["10 s", "50 s", "3 min"]);
});

test("a re-score is not a first run, because its answers already finished", () => {
	expect(isFirstRun({ status: "running", finished_at: null })).toBe(true);
	expect(
		isFirstRun({ status: "running", finished_at: "2026-12-01T00:00:00Z" }),
	).toBe(false);
	expect(isFirstRun({ status: "completed", finished_at: null })).toBe(false);
});
