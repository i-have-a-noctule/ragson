import { KIND_LABELS } from "@/features/infrastructure";
import type { StoreProvenance } from "./experiment-types";

const UNREPORTED_VERSION = "Not reported";

export interface StoreUsedRow {
	connectionId: string;
	kindLabel: string;
	store: string;
	version: string;
}

export const storesUsedRows = (
	stores: readonly StoreProvenance[],
): StoreUsedRow[] =>
	stores.map((store) => ({
		connectionId: store.connection_id,
		kindLabel: KIND_LABELS[store.kind],
		store: store.display_name,
		version: store.server_version ?? UNREPORTED_VERSION,
	}));
