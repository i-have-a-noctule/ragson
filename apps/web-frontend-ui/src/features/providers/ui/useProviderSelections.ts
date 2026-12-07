import { useCallback, useMemo } from "react";

import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import { storedValue, useStoredValue } from "@/shared/lib/stored-value";
import { useProviderConnections, useProviders } from "../api/provider-queries";
import {
	completeSelection,
	knownSelections,
	PROVIDER_SELECTIONS_STORAGE_KEY,
	storedSelectionsSchema,
} from "../model/provider-selections";
import type {
	ProviderRole,
	ProviderSelection,
	ProviderSelections,
} from "../model/provider-types";

const MODEL_TYPING_DEBOUNCE_MS = 500;
const NO_SELECTIONS: ProviderSelections = {};

const storedSelections = storedValue(
	PROVIDER_SELECTIONS_STORAGE_KEY,
	storedSelectionsSchema,
	{},
);

export function useProviderSelections() {
	const connections = useProviderConnections();
	const stored = useStoredValue(storedSelections);
	const selections = useMemo(() => {
		if (!connections.data) return NO_SELECTIONS;
		const knownConnectionIds = new Set(
			connections.data.map((connection) => connection.connection_id),
		);
		return knownSelections(stored, knownConnectionIds);
	}, [stored, connections.data]);

	const changeSelections = useCallback(
		(nextSelections: ProviderSelections) =>
			storedSelections.write(nextSelections),
		[],
	);

	return { selections, changeSelections };
}

export function useSettledEmbeddingSelection(): ProviderSelection | null {
	const { selections } = useProviderSelections();
	const embedding = completeSelection(selections.embedding);
	const connectionId = useDebouncedValue(
		embedding?.connection_id ?? null,
		MODEL_TYPING_DEBOUNCE_MS,
	);
	const model = useDebouncedValue(
		embedding?.model.trim() ?? null,
		MODEL_TYPING_DEBOUNCE_MS,
	);
	return useMemo(
		() =>
			connectionId && model ? { connection_id: connectionId, model } : null,
		[connectionId, model],
	);
}

/** The model a job starts with for a role: the choice saved in this browser, else the role default from Models. */
export function useDefaultSelection(
	role: ProviderRole,
): ProviderSelection | null {
	const { selections } = useProviderSelections();
	const providers = useProviders();
	const saved = selections[role];
	if (saved) return saved;
	return providers.status === "ready"
		? (providers.defaults.defaults[role] ?? null)
		: null;
}
