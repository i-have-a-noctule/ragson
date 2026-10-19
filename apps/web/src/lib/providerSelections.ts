import {
	PROVIDER_ROLES,
	type ProviderConnectionView,
	type ProviderRole,
	type ProviderSelection,
	type ProviderSelections,
	ROLE_CAPABILITY,
} from './providers/schemas';

const STORAGE_KEY = 'rag-arena.provider-selections.v1';

const isRecord = (candidate: unknown): candidate is Record<string, unknown> =>
	typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate);

const isNonEmptyString = (candidate: unknown): candidate is string => typeof candidate === 'string' && candidate.length > 0;

const isSelection = (candidate: unknown): candidate is ProviderSelection =>
	isRecord(candidate) && isNonEmptyString(candidate.connection_id) && isNonEmptyString(candidate.model);

export const connectionsForRole = (role: ProviderRole, connections: ProviderConnectionView[]) =>
	connections.filter(
		(connection) =>
			connection.enabled_capabilities.includes(ROLE_CAPABILITY[role]) ||
			(role === 'rerank' && connection.enabled_capabilities.includes('llm')),
	);

export function readStoredSelections(knownConnectionIds: ReadonlySet<string>): ProviderSelections {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
		if (!isRecord(stored)) return {};
		const selections: ProviderSelections = {};
		for (const role of PROVIDER_ROLES) {
			const candidate = stored[role];
			const isUsable = isSelection(candidate) && knownConnectionIds.has(candidate.connection_id);
			if (isUsable) selections[role] = candidate;
		}
		return selections;
	} catch {
		return {};
	}
}

export function writeStoredSelections(selections: ProviderSelections): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(selections));
	} catch {
		// Storage can be blocked (private mode); the selections still apply until the page reloads.
	}
}
