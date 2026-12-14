import { useSyncExternalStore } from "react";
import type { z } from "zod";

export interface StoredValue<Value> {
	read: () => Value;
	write: (value: Value) => void;
	subscribe: (onChange: () => void) => () => void;
}

export function storedValue<Schema extends z.ZodType>(
	storageKey: string,
	schema: Schema,
	fallback: z.infer<Schema>,
): StoredValue<z.infer<Schema>> {
	type Value = z.infer<Schema>;
	const listeners = new Set<() => void>();
	let cachedText: string | null | undefined;
	let cachedValue: Value = fallback;

	const read = (): Value => {
		let storedText: string | null = null;
		try {
			storedText = localStorage.getItem(storageKey);
		} catch {
			return cachedValue;
		}
		if (storedText === cachedText) return cachedValue;
		cachedText = storedText;
		try {
			const parsed = schema.safeParse(JSON.parse(storedText ?? "null"));
			cachedValue = parsed.success ? parsed.data : fallback;
		} catch {
			cachedValue = fallback;
		}
		return cachedValue;
	};

	const write = (value: Value) => {
		cachedValue = value;
		try {
			const text = JSON.stringify(value);
			localStorage.setItem(storageKey, text);
			cachedText = text;
		} catch {
			// Storage can be blocked (private mode); the value still applies until the page reloads.
			cachedText = undefined;
		}
		for (const listener of listeners) listener();
	};

	const subscribe = (onChange: () => void) => {
		listeners.add(onChange);
		const onStorage = (event: StorageEvent) => {
			if (event.key === storageKey) onChange();
		};
		window.addEventListener("storage", onStorage);
		return () => {
			listeners.delete(onChange);
			window.removeEventListener("storage", onStorage);
		};
	};

	return { read, write, subscribe };
}

export function useStoredValue<Value>(stored: StoredValue<Value>): Value {
	return useSyncExternalStore(stored.subscribe, stored.read, stored.read);
}
