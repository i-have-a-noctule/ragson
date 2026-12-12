import { beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

import { storedValue } from "./stored-value";

const STORAGE_KEY = "test.stored-value";
const counterSchema = z.object({ count: z.number() });

beforeEach(() => localStorage.clear());

test("returns the fallback when nothing is stored", () => {
	const counter = storedValue(STORAGE_KEY, counterSchema, { count: 0 });
	expect(counter.read()).toEqual({ count: 0 });
});

test("returns the fallback when the stored value does not match the schema", () => {
	localStorage.setItem(STORAGE_KEY, JSON.stringify({ count: "three" }));
	const counter = storedValue(STORAGE_KEY, counterSchema, { count: 0 });
	expect(counter.read()).toEqual({ count: 0 });
});

test("reads back what it wrote and keeps the same object between reads", () => {
	const counter = storedValue(STORAGE_KEY, counterSchema, { count: 0 });
	counter.write({ count: 2 });
	expect(counter.read()).toEqual({ count: 2 });
	expect(counter.read()).toBe(counter.read());
});

test("notifies subscribers on write", () => {
	const counter = storedValue(STORAGE_KEY, counterSchema, { count: 0 });
	const onChange = vi.fn();
	const unsubscribe = counter.subscribe(onChange);
	counter.write({ count: 1 });
	unsubscribe();
	counter.write({ count: 2 });
	expect(onChange).toHaveBeenCalledOnce();
});
