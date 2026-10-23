import { expect, test } from "vitest";

import { compareNewestFirst } from "./model-recency";

const newestFirst = (modelIds: string[]) =>
	[...modelIds].sort(compareNewestFirst);

test("orders model ids by their version number, newest first", () => {
	expect(
		newestFirst(["gpt-4o", "gpt-5", "openai/gpt-6-luna", "gpt-4.1", "gpt-5.1"]),
	).toEqual(["openai/gpt-6-luna", "gpt-5.1", "gpt-5", "gpt-4.1", "gpt-4o"]);
});

test("breaks version ties with the date stamp", () => {
	expect(
		newestFirst([
			"claude-3-5-sonnet-20240620",
			"claude-sonnet-4-20250514",
			"claude-3-5-sonnet-20241022",
			"claude-opus-4-5-20251101",
		]),
	).toEqual([
		"claude-opus-4-5-20251101",
		"claude-sonnet-4-20250514",
		"claude-3-5-sonnet-20241022",
		"claude-3-5-sonnet-20240620",
	]);
});

test("does not read parameter or context sizes as versions", () => {
	expect(newestFirst(["llama-3.1-70b", "llama-3.3-8b"])).toEqual([
		"llama-3.3-8b",
		"llama-3.1-70b",
	]);
});

test("puts ids without a version last, alphabetically", () => {
	expect(
		newestFirst(["text-embedding-ada-002", "zeta", "text-embedding-3-large"]),
	).toEqual(["text-embedding-3-large", "text-embedding-ada-002", "zeta"]);
});

test("reads versions written right after the family name", () => {
	expect(
		newestFirst([
			"qwen/qwen3.7-plus",
			"qwen/qwen3.8-2.4t-a95b",
			"qwen/qwen3.8-27b:free",
		]),
	).toEqual([
		"qwen/qwen3.8-2.4t-a95b",
		"qwen/qwen3.8-27b:free",
		"qwen/qwen3.7-plus",
	]);
});

test("reads month-year stamps as dates, not versions", () => {
	expect(
		newestFirst([
			"cohere/command-r-08-2024",
			"openai/gpt-4o",
			"cohere/command-r7b-12-2024",
			"mistral/mistral-large-2411",
		]),
	).toEqual([
		"openai/gpt-4o",
		"cohere/command-r7b-12-2024",
		"mistral/mistral-large-2411",
		"cohere/command-r-08-2024",
	]);
});
