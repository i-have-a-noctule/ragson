import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delayMs: number): T {
	const [debouncedValue, setDebouncedValue] = useState(value);

	useEffect(() => {
		const debounceTimer = window.setTimeout(
			() => setDebouncedValue(value),
			delayMs,
		);
		return () => window.clearTimeout(debounceTimer);
	}, [value, delayMs]);

	return debouncedValue;
}
