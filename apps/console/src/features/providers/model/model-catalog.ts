import { formatBytes } from "@/shared/lib/format";
import { MISSING_FACT, modelOptionFacts } from "./model-option-facts";
import { compareNewestFirst } from "./model-recency";
import {
	LOCAL_CONNECTION_ID,
	PROVIDER_ROLES,
	ROLE_CAPABILITY,
	ROLE_LABELS,
} from "./provider-roles";
import type {
	CatalogFilter,
	CatalogModel,
	CatalogModelSource,
	ConnectionModelOption,
	LocalModelInfo,
	LocalModelState,
	ProviderCapability,
	ProviderConnectionView,
	ProviderModelOption,
	ProviderRole,
	RoleDefaultsView,
	RoleUsage,
} from "./provider-types";

const ROLES_FALLING_BACK_TO_LLM: ProviderRole[] = [
	"judge_llm",
	"enrichment_llm",
	"chunk_context_llm",
	"entity_extraction_llm",
	"vision_llm",
];
const SOURCE_ORDER: Record<CatalogModelSource, number> = {
	role_default: 0,
	local: 1,
	connection_catalog: 2,
};

interface CatalogInput {
	defaults: RoleDefaultsView;
	connections: ProviderConnectionView[];
	localModels: LocalModelInfo[];
	connectionOptions: ConnectionModelOption[];
}

export const catalogKey = (
	connectionId: string,
	capability: ProviderCapability,
	model: string,
) => `${connectionId}\n${capability}\n${model}`;

function upsertModel(
	models: Map<string, CatalogModel>,
	candidate: CatalogModel,
): void {
	const existing = models.get(candidate.key);
	if (!existing) {
		models.set(candidate.key, candidate);
		return;
	}
	const ranksHigher =
		SOURCE_ORDER[candidate.source] < SOURCE_ORDER[existing.source];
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
		(role) => !defaults.defaults[role] && defaults.sources[role] === "fallback",
	).map((role) => ({ role, viaFallback: true }));
}

export function buildCatalog({
	defaults,
	connections,
	localModels,
	connectionOptions,
}: CatalogInput): CatalogModel[] {
	const connectionsById = new Map(
		connections.map((connection) => [connection.connection_id, connection]),
	);
	const models = new Map<string, CatalogModel>();

	for (const role of PROVIDER_ROLES) {
		const selection = defaults.defaults[role];
		if (!selection) continue;
		const connection = connectionsById.get(selection.connection_id);
		const roleModel = modelOnConnection(
			connection,
			selection.connection_id,
			ROLE_CAPABILITY[role],
			selection.model,
			"role_default",
		);
		upsertModel(models, {
			...roleModel,
			usedBy: [{ role, viaFallback: defaults.sources[role] === "fallback" }],
		});
	}

	const llmSelection = defaults.defaults.llm;
	if (llmSelection) {
		const llmKey = catalogKey(
			llmSelection.connection_id,
			"llm",
			llmSelection.model,
		);
		const llmModel = models.get(llmKey);
		if (llmModel)
			models.set(llmKey, {
				...llmModel,
				usedBy: [...llmModel.usedBy, ...fallbackUsages(defaults)],
			});
	}

	const localConnection = connectionsById.get(LOCAL_CONNECTION_ID);
	for (const localModel of localModels) {
		const onLocalConnection = modelOnConnection(
			localConnection,
			LOCAL_CONNECTION_ID,
			localModel.capability,
			localModel.model_id,
			"local",
		);
		upsertModel(models, { ...onLocalConnection, localModel });
	}

	for (const { connectionId, option } of connectionOptions) {
		const listedModel = modelOnConnection(
			connectionsById.get(connectionId),
			connectionId,
			option.capability,
			option.model,
			"connection_catalog",
		);
		upsertModel(models, listedModel);
	}

	return [...models.values()].sort(
		(first, second) =>
			SOURCE_ORDER[first.source] - SOURCE_ORDER[second.source] ||
			(first.source === "connection_catalog"
				? compareNewestFirst(first.model, second.model)
				: first.model.localeCompare(second.model)),
	);
}

export const scopeCatalog = (
	models: CatalogModel[],
	connectionId: string | null,
) =>
	connectionId
		? models.filter((model) => model.connectionId === connectionId)
		: models;

export function matchesCatalogSearch(
	model: CatalogModel,
	filter: CatalogFilter,
	normalizedQuery: string,
): boolean {
	const matchesFilter = filter === "all" || model.capability === filter;
	const matchesQuery =
		!normalizedQuery ||
		model.model.toLowerCase().includes(normalizedQuery) ||
		model.connectionName.toLowerCase().includes(normalizedQuery);
	return matchesFilter && matchesQuery;
}

export const describeRoleUsage = ({ role, viaFallback }: RoleUsage) =>
	viaFallback ? `${ROLE_LABELS[role]} (fallback)` : ROLE_LABELS[role];

export function isModelDefaultFor(
	model: CatalogModel,
	role: ProviderRole,
	defaults: RoleDefaultsView,
): boolean {
	const selection = defaults.defaults[role];
	const isChosenOnPurpose = defaults.sources[role] !== "fallback";
	return (
		isChosenOnPurpose &&
		selection?.connection_id === model.connectionId &&
		selection.model === model.model
	);
}

const MAX_CONNECTION_CATALOG_MATCHES = 25;

const FALLBACK_DESCRIPTIONS: Partial<Record<ProviderRole, string>> = {
	judge_llm: "Uses the LLM connection",
	enrichment_llm: "Uses the LLM connection",
	chunk_context_llm: "Uses the LLM connection",
	entity_extraction_llm: "Uses the LLM connection",
	vision_llm: "Uses the LLM connection",
	decision: "Correctness judge turned off",
	routing_decision: "Uses the Judge model",
	rerank_decision: "Uses the Judge model",
};

export function describeCurrentDefault(
	role: ProviderRole,
	defaults: RoleDefaultsView,
	connections: ProviderConnectionView[],
): string {
	const selection = defaults.defaults[role];
	if (!selection) return FALLBACK_DESCRIPTIONS[role] ?? "None";
	const connection = connections.find(
		(candidate) => candidate.connection_id === selection.connection_id,
	);
	return `${connection?.display_name ?? selection.connection_id} · ${selection.model}`;
}

export function limitConnectionCatalogMatches(models: CatalogModel[]): {
	shown: CatalogModel[];
	hiddenCount: number;
} {
	const connectionCatalogMatches = models.filter(
		(model) => model.source === "connection_catalog",
	);
	const otherMatches = models.filter(
		(model) => model.source !== "connection_catalog",
	);
	return {
		shown: [
			...otherMatches,
			...connectionCatalogMatches.slice(0, MAX_CONNECTION_CATALOG_MATCHES),
		],
		hiddenCount: Math.max(
			0,
			connectionCatalogMatches.length - MAX_CONNECTION_CATALOG_MATCHES,
		),
	};
}

export function catalogSummary(
	models: CatalogModel[],
	localModelCount: number,
): string {
	const remoteInUseCount = models.filter(
		(model) => model.source === "role_default" && !model.localModel,
	).length;
	const remoteLabel = remoteInUseCount === 1 ? "remote model" : "remote models";
	const remoteSummary = `${remoteInUseCount} ${remoteLabel} in use`;
	if (localModelCount === 0) return remoteSummary;
	const localLabel = localModelCount === 1 ? "local model" : "local models";
	return `${remoteSummary}, ${localModelCount} ${localLabel} available`;
}

export const huggingFaceCapabilityFor = (
	filter: CatalogFilter,
): ProviderCapability | null =>
	filter === "embedding" || filter === "rerank" ? filter : null;

export const isAwaitingDownload = (model: CatalogModel) =>
	model.localModel !== null && model.localModel.state !== "ready";

export interface DownloadableModelOption {
	option: ProviderModelOption;
	isDownloading: boolean;
}

export interface ArrangedModelOptions {
	selectable: ProviderModelOption[];
	downloadable: DownloadableModelOption[];
}

const UNSCORED = Number.NEGATIVE_INFINITY;

const benchmarkValueOf = (option: ProviderModelOption) =>
	option.benchmark?.value ?? UNSCORED;

// Local models of one capability share a benchmark, so the best scored come first.
const byBenchmarkThenName = (
	first: ProviderModelOption,
	second: ProviderModelOption,
) =>
	benchmarkValueOf(second) - benchmarkValueOf(first) ||
	first.model.localeCompare(second.model);

// Downloaded local models come first; the rest can only be downloaded. Remote models are newest first.
export function arrangeModelOptions(
	options: readonly ProviderModelOption[],
	localModels: readonly LocalModelInfo[],
): ArrangedModelOptions {
	const localStateOf = (option: ProviderModelOption): LocalModelState =>
		localModels.find(
			(localModel) =>
				localModel.model_id === option.model &&
				localModel.capability === option.capability,
		)?.state ?? (option.downloaded ? "ready" : "not_downloaded");
	const localOptions = options
		.filter((option) => option.source === "local")
		.sort(byBenchmarkThenName);
	return {
		selectable: [
			...localOptions.filter((option) => localStateOf(option) === "ready"),
			...options
				.filter((option) => option.source !== "local")
				.sort((first, second) => compareNewestFirst(first.model, second.model)),
		],
		downloadable: localOptions
			.filter((option) => localStateOf(option) !== "ready")
			.map((option) => ({
				option,
				isDownloading: localStateOf(option) === "downloading",
			})),
	};
}

function describeOptionSource(option: ProviderModelOption): string {
	if (option.source === "local")
		return option.downloaded ? "downloaded" : "not downloaded";
	if (option.source === "live") return "from the provider";
	if (option.source === "configured") return "listed on the connection";
	return option.context_window_tokens
		? `${option.context_window_tokens.toLocaleString("en-US")} tokens`
		: "catalog";
}

export function describeModelOption(option: ProviderModelOption): string {
	const { cost } = modelOptionFacts(option);
	const description =
		cost === MISSING_FACT ? describeOptionSource(option) : cost;
	return [
		description,
		...(option.supports_tool_calling === false ? ["can't call tools"] : []),
		...(option.trains_on_data ? ["trains on your data"] : []),
	].join(", ");
}

export function describeDownloadSize(model: LocalModelInfo): string {
	if (model.size_bytes == null) return "Unknown";
	return `${formatBytes(model.size_bytes)}${model.size_is_approximate ? " (approx.)" : ""}`;
}
