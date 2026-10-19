import {
	type CatalogFilter,
	type CatalogModel,
	type CatalogModelSource,
	type ConnectionModelOption,
	LOCAL_CONNECTION_ID,
	type LocalModelInfo,
	PROVIDER_ROLES,
	type ProviderCapability,
	type ProviderConnectionView,
	type ProviderRole,
	ROLE_CAPABILITY,
	ROLE_LABELS,
	type RoleDefaultsView,
	type RoleUsage,
} from './schemas';

const ROLES_FALLING_BACK_TO_LLM: ProviderRole[] = ['judge_llm', 'rerank'];
const SOURCE_ORDER: Record<CatalogModelSource, number> = { role_default: 0, local: 1, connection_catalog: 2 };

interface CatalogInput {
	defaults: RoleDefaultsView;
	connections: ProviderConnectionView[];
	localModels: LocalModelInfo[];
	connectionOptions: ConnectionModelOption[];
}

export const catalogKey = (connectionId: string, capability: ProviderCapability, model: string) =>
	`${connectionId}\n${capability}\n${model}`;

function upsertModel(models: Map<string, CatalogModel>, candidate: CatalogModel): void {
	const existing = models.get(candidate.key);
	if (!existing) {
		models.set(candidate.key, candidate);
		return;
	}
	const ranksHigher = SOURCE_ORDER[candidate.source] < SOURCE_ORDER[existing.source];
	models.set(candidate.key, {
		...existing,
		source: ranksHigher ? candidate.source : existing.source,
		usedBy: [...existing.usedBy, ...candidate.usedBy],
		localModel: existing.localModel ?? candidate.localModel,
	});
}

function modelOnConnection(
	connection: ProviderConnectionView | undefined,
	connectionId: string,
	capability: ProviderCapability,
	model: string,
	source: CatalogModelSource,
): CatalogModel {
	return {
		key: catalogKey(connectionId, capability, model),
		connectionId,
		connectionName: connection?.display_name ?? connectionId,
		connectionState: connection?.status.state ?? null,
		model,
		capability,
		source,
		usedBy: [],
		localModel: null,
	};
}

function fallbackUsages(defaults: RoleDefaultsView): RoleUsage[] {
	return ROLES_FALLING_BACK_TO_LLM.filter(
		(role) => !defaults.defaults[role] && defaults.sources[role] === 'fallback',
	).map((role) => ({ role, viaFallback: true }));
}

export function buildCatalog({ defaults, connections, localModels, connectionOptions }: CatalogInput): CatalogModel[] {
	const connectionsById = new Map(connections.map((connection) => [connection.connection_id, connection]));
	const models = new Map<string, CatalogModel>();

	for (const role of PROVIDER_ROLES) {
		const selection = defaults.defaults[role];
		if (!selection) continue;
		const connection = connectionsById.get(selection.connection_id);
		const roleModel = modelOnConnection(connection, selection.connection_id, ROLE_CAPABILITY[role], selection.model, 'role_default');
		upsertModel(models, { ...roleModel, usedBy: [{ role, viaFallback: defaults.sources[role] === 'fallback' }] });
	}

	const llmSelection = defaults.defaults.llm;
	if (llmSelection) {
		const llmKey = catalogKey(llmSelection.connection_id, 'llm', llmSelection.model);
		const llmModel = models.get(llmKey);
		if (llmModel) models.set(llmKey, { ...llmModel, usedBy: [...llmModel.usedBy, ...fallbackUsages(defaults)] });
	}

	const localConnection = connectionsById.get(LOCAL_CONNECTION_ID);
	for (const localModel of localModels) {
		const onLocalConnection = modelOnConnection(localConnection, LOCAL_CONNECTION_ID, localModel.capability, localModel.model_id, 'local');
		upsertModel(models, { ...onLocalConnection, localModel });
	}

	for (const { connectionId, option } of connectionOptions) {
		const listedModel = modelOnConnection(connectionsById.get(connectionId), connectionId, option.capability, option.model, 'connection_catalog');
		upsertModel(models, listedModel);
	}

	return [...models.values()].sort(
		(first, second) => SOURCE_ORDER[first.source] - SOURCE_ORDER[second.source] || first.model.localeCompare(second.model),
	);
}

export function matchesCatalogSearch(model: CatalogModel, filter: CatalogFilter, normalizedQuery: string): boolean {
	const matchesFilter = filter === 'all' || model.capability === filter;
	const matchesQuery =
		!normalizedQuery ||
		model.model.toLowerCase().includes(normalizedQuery) ||
		model.connectionName.toLowerCase().includes(normalizedQuery);
	return matchesFilter && matchesQuery;
}

export const describeRoleUsage = ({ role, viaFallback }: RoleUsage) =>
	viaFallback ? `${ROLE_LABELS[role]} (fallback)` : ROLE_LABELS[role];

export function isModelDefaultFor(model: CatalogModel, role: ProviderRole, defaults: RoleDefaultsView): boolean {
	const selection = defaults.defaults[role];
	const isChosenOnPurpose = defaults.sources[role] !== 'fallback';
	return isChosenOnPurpose && selection?.connection_id === model.connectionId && selection.model === model.model;
}
