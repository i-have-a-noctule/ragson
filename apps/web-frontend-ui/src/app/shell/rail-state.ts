import { z } from "zod";

import { storedValue, useStoredValue } from "@/shared/lib/stored-value";

const RAIL_EXPANDED_STORAGE_KEY = "rag-arena.rail-expanded.v1";

const storedRailExpanded = storedValue(
	RAIL_EXPANDED_STORAGE_KEY,
	z.boolean(),
	true,
);

export function useRailExpanded() {
	const isExpanded = useStoredValue(storedRailExpanded);
	return { isExpanded, setExpanded: storedRailExpanded.write };
}
