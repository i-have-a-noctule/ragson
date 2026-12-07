import { useQuery } from "@tanstack/react-query";
import {
	Activity,
	Check,
	ChevronDown,
	Cpu,
	Download,
	RotateCcw,
	Search,
	Trash2,
	Users,
	X,
	Zap,
} from "lucide-react";
import { type SyntheticEvent, useMemo, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import type { components } from "@/shared/api/schema.gen";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import { formatBytes } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { Input } from "@/shared/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	useDeleteLocalModel,
	useUpdateRoleDefault,
} from "../api/provider-mutations";
import {
	localModelsQueryOptions,
	useConnectionCatalogs,
} from "../api/provider-queries";
import {
	buildCatalog,
	catalogSummary,
	describeCurrentDefault,
	describeRoleUsage,
	huggingFaceCapabilityFor,
	isAwaitingDownload,
	isModelDefaultFor,
	limitConnectionCatalogMatches,
	matchesCatalogSearch,
	scopeCatalog,
} from "../model/model-catalog";
import {
	CAPABILITY_LABELS,
	CAPABILITY_ROLES,
	LOCAL_CONNECTION_ID,
	ROLE_LABELS,
} from "../model/provider-roles";
import type {
	CatalogFilter,
	CatalogModel,
	ConnectionModelOption,
	LocalModelInfo,
	LocalModelRequest,
	LocalModelState,
	ProviderCapability,
	ProviderConnectionView,
	ProviderRole,
	ProviderSelection,
	RoleDefaultSource,
	RoleDefaultsView,
} from "../model/provider-types";
import { LocalModelConfirmDialog } from "./LocalModelConfirmDialog";
import { StatusBadge } from "./StatusBadge";

type RunStatus = components["schemas"]["RunStatus"];

const SEARCH_DEBOUNCE_MS = 250;
const PERCENT = 100;
const COLUMN_COUNT = 5;

const FILTERS: { filter: CatalogFilter; label: string }[] = [
	{ filter: "all", label: "All" },
	{ filter: "llm", label: CAPABILITY_LABELS.llm },
	{ filter: "embedding", label: CAPABILITY_LABELS.embedding },
	{ filter: "rerank", label: CAPABILITY_LABELS.rerank },
	{ filter: "decision", label: CAPABILITY_LABELS.decision },
];

const NO_LOCAL_MODELS: LocalModelInfo[] = [];
const NO_CONNECTION_OPTIONS: ConnectionModelOption[] = [];

const LOCAL_STATE_LABELS: Record<LocalModelState, string> = {
	not_downloaded: "Not downloaded",
	downloading: "Downloading",
	ready: "Downloaded",
	failed: "Failed",
};

const LOCAL_STATE_PILL_STATUS: Record<LocalModelState, RunStatus> = {
	not_downloaded: "pending",
	downloading: "running",
	ready: "done",
	failed: "failed",
};

const SOURCE_LABELS: Record<RoleDefaultSource, string> = {
	user: "set here",
	environment: "from environment",
	fallback: "fallback",
	broken: "broken, pick another",
	none: "not set",
};

interface ModelCatalogProps {
	connections: ProviderConnectionView[];
	defaults: RoleDefaultsView;
	canWrite: boolean;
	writeDisabledReason: string;
	connectionId?: string;
}

const assignPanelId = (model: CatalogModel) =>
	`assign-${model.key.replace(/\W+/g, "-")}`;

function DownloadProgress({ localModel }: { localModel: LocalModelInfo }) {
	const downloadedBytes = localModel.downloaded_bytes ?? 0;
	const totalBytes = localModel.size_bytes ?? 0;
	const progressPercent = totalBytes
		? Math.min(PERCENT, (downloadedBytes / totalBytes) * PERCENT)
		: 0;
	return (
		<span className="local-model-progress">
			<span
				className="bar"
				role="progressbar"
				aria-label={`Downloading ${localModel.display_name}`}
				aria-valuenow={Math.round(progressPercent)}
				aria-valuemin={0}
				aria-valuemax={PERCENT}
			>
				<span style={{ width: `${progressPercent}%` }} />
			</span>
			<span className="count">
				{formatBytes(downloadedBytes)}
				{totalBytes ? ` of ${formatBytes(totalBytes)}` : ""}
			</span>
		</span>
	);
}

function ModelStatus({ model }: { model: CatalogModel }) {
	if (model.localModel) {
		const { state } = model.localModel;
		return (
			<div className="catalog-status">
				<span
					className="status-pill"
					data-status={LOCAL_STATE_PILL_STATUS[state]}
				>
					{state === "downloading" && (
						<span className="pulse" aria-hidden="true" />
					)}
					{LOCAL_STATE_LABELS[state]}
				</span>
				{state === "downloading" && (
					<DownloadProgress localModel={model.localModel} />
				)}
				{model.localModel.error && (
					<span className="row-error">{model.localModel.error}</span>
				)}
			</div>
		);
	}
	if (model.source === "connection_catalog" || !model.connectionState) {
		return (
			<span className="status-pill" data-status="pending">
				Available
			</span>
		);
	}
	return <StatusBadge state={model.connectionState} />;
}

interface CatalogToolbarProps {
	query: string;
	filter: CatalogFilter;
	onQueryChange: (query: string) => void;
	onFilterChange: (filter: CatalogFilter) => void;
}

function CatalogToolbar({
	query,
	filter,
	onQueryChange,
	onFilterChange,
}: CatalogToolbarProps) {
	return (
		<div className="catalog-toolbar">
			<div className="catalog-search">
				<label className="sr-only" htmlFor="model-catalog-search">
					Search models
				</label>
				<Search aria-hidden="true" />
				<Input
					id="model-catalog-search"
					type="search"
					placeholder="Search models, for example sonnet or bge"
					autoComplete="off"
					spellCheck={false}
					value={query}
					onChange={(event) => onQueryChange(event.target.value)}
				/>
			</div>
			<div
				className="segmented"
				role="radiogroup"
				aria-label="What the model does"
			>
				{FILTERS.map(({ filter: candidate, label }) => (
					<label key={candidate}>
						<input
							type="radio"
							name="model_catalog_filter"
							checked={filter === candidate}
							onChange={() => onFilterChange(candidate)}
						/>
						{label}
					</label>
				))}
			</div>
		</div>
	);
}

interface RoleAssignmentsProps {
	model: CatalogModel;
	defaults: RoleDefaultsView;
	connections: ProviderConnectionView[];
	canWrite: boolean;
	writeDisabledReason: string;
	isSaving: boolean;
	onAssign: (role: ProviderRole, selection: ProviderSelection | null) => void;
}

function RoleAssignments({
	model,
	defaults,
	connections,
	canWrite,
	writeDisabledReason,
	isSaving,
	onAssign,
}: RoleAssignmentsProps) {
	const mustDownloadFirst = isAwaitingDownload(model);
	const selection: ProviderSelection = {
		connection_id: model.connectionId,
		model: model.model,
	};
	return (
		<div className="catalog-assign">
			<p className="hint">
				Use <code>{model.model}</code> as the default for:
			</p>
			<ul className="role-defaults">
				{CAPABILITY_ROLES[model.capability].map((role) => {
					const isDefault = isModelDefaultFor(model, role, defaults);
					const isSetHere = defaults.sources[role] === "user";
					return (
						<li key={role} data-source={defaults.sources[role]}>
							<div className="role-defaults-row">
								<span className="role-defaults-role">{ROLE_LABELS[role]}</span>
								<span className="role-defaults-value">
									{describeCurrentDefault(role, defaults, connections)}
								</span>
								<span
									className={
										defaults.sources[role] === "broken" ? "tag tag-warn" : "tag"
									}
								>
									{SOURCE_LABELS[defaults.sources[role]]}
								</span>
								{isDefault && !isSetHere && (
									<span className="tag tag-default">In use</span>
								)}
								{isDefault && isSetHere && (
									<Button
										type="button"
										variant="text"
										disabled={!canWrite || isSaving}
										title={canWrite ? undefined : writeDisabledReason}
										onClick={() => onAssign(role, null)}
									>
										<RotateCcw size={14} aria-hidden="true" />
										Use environment default
									</Button>
								)}
								{!isDefault && (
									<Button
										type="button"
										variant="text"
										disabled={!canWrite || isSaving || mustDownloadFirst}
										title={canWrite ? undefined : writeDisabledReason}
										onClick={() => onAssign(role, selection)}
									>
										<Check size={14} aria-hidden="true" />
										Make default
									</Button>
								)}
							</div>
						</li>
					);
				})}
			</ul>
			{mustDownloadFirst && (
				<p className="hint">Download this model before making it a default.</p>
			)}
		</div>
	);
}

interface CatalogRowProps {
	model: CatalogModel;
	isAssigning: boolean;
	canWrite: boolean;
	writeDisabledReason: string;
	onToggleAssign: () => void;
	onDownload: (localModel: LocalModelInfo) => void;
	onDelete: (localModel: LocalModelInfo) => Promise<void>;
}

function CatalogRow({
	model,
	isAssigning,
	canWrite,
	writeDisabledReason,
	onToggleAssign,
	onDownload,
	onDelete,
}: CatalogRowProps) {
	const { localModel } = model;
	const canDownload =
		localModel !== null &&
		(localModel.state === "not_downloaded" || localModel.state === "failed");
	const isDownloaded = localModel?.state === "ready";
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	return (
		<TableRow className={isAssigning ? "is-assigning" : undefined}>
			<TableHead scope="row" className="sticky-col">
				<span className="strategy-cell">
					<span className="catalog-model-id">{model.model}</span>
					<span className="strategy-id">{model.connectionName}</span>
				</span>
			</TableHead>
			<TableCell>
				<span className="tag">{CAPABILITY_LABELS[model.capability]}</span>
			</TableCell>
			<TableCell>
				{model.usedBy.length > 0 ? (
					<span className="catalog-used-by">
						{model.usedBy.map(describeRoleUsage).join(", ")}
					</span>
				) : (
					<span className="hint">Not used</span>
				)}
			</TableCell>
			<TableCell>
				<ModelStatus model={model} />
			</TableCell>
			<TableCell>
				<div className="catalog-actions">
					{canDownload && localModel && (
						<Button
							type="button"
							variant="text"
							disabled={!canWrite}
							title={writeTitle}
							onClick={() => onDownload(localModel)}
						>
							<Download size={14} aria-hidden="true" />
							Download
						</Button>
					)}
					{!canDownload && localModel?.state !== "downloading" && (
						<Button
							type="button"
							variant="text"
							aria-expanded={isAssigning}
							aria-controls={assignPanelId(model)}
							onClick={onToggleAssign}
						>
							Use for
							<ChevronDown size={14} aria-hidden="true" />
						</Button>
					)}
					{isDownloaded && localModel && (
						<ConfirmButton
							label="Delete"
							confirmLabel="Delete for good"
							confirmNote="Removes it from the Hugging Face cache."
							icon={Trash2}
							variant="text"
							tone="danger"
							disabled={!canWrite}
							title={writeTitle}
							onConfirm={() => onDelete(localModel)}
						/>
					)}
				</div>
			</TableCell>
		</TableRow>
	);
}

function CustomModelForm({
	capability,
	onInspect,
}: {
	capability: ProviderCapability;
	onInspect: (request: LocalModelRequest) => void;
}) {
	const [modelId, setModelId] = useState("");
	const submit = (event: SyntheticEvent) => {
		event.preventDefault();
		if (modelId.trim()) onInspect({ modelId: modelId.trim(), capability });
	};
	return (
		<form className="model-combobox" onSubmit={submit}>
			<label className="sr-only" htmlFor="custom-local-model">
				Hugging Face model id
			</label>
			<Input
				id="custom-local-model"
				placeholder="organization/model-name"
				spellCheck={false}
				value={modelId}
				onChange={(event) => setModelId(event.target.value)}
			/>
			<Button type="submit" variant="secondary" disabled={!modelId.trim()}>
				Add Hugging Face {CAPABILITY_LABELS[capability].toLowerCase()} model
			</Button>
		</form>
	);
}

export function ModelCatalog({
	connections,
	defaults,
	canWrite,
	writeDisabledReason,
	connectionId,
}: ModelCatalogProps) {
	const localModels = useQuery(localModelsQueryOptions());
	const updateRoleDefault = useUpdateRoleDefault();
	const deleteLocalModel = useDeleteLocalModel();
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState<CatalogFilter>("all");
	const [assigningKey, setAssigningKey] = useState<string | null>(null);
	const [confirmRequest, setConfirmRequest] =
		useState<LocalModelRequest | null>(null);
	const [error, setError] = useState<string | null>(null);

	const normalizedQuery = useDebouncedValue(
		query.trim().toLowerCase(),
		SEARCH_DEBOUNCE_MS,
	);
	const isSearching = normalizedQuery.length > 0;
	const scopedConnections = connectionId
		? connections.filter(
				(connection) => connection.connection_id === connectionId,
			)
		: connections;
	const connectionCatalogs = useConnectionCatalogs(
		scopedConnections,
		isSearching,
	);
	const installableModels = localModels.data ?? NO_LOCAL_MODELS;
	const connectionOptions =
		isSearching && connectionCatalogs.status === "ready"
			? connectionCatalogs.options
			: NO_CONNECTION_OPTIONS;

	const catalog = useMemo(
		() =>
			scopeCatalog(
				buildCatalog({
					defaults,
					connections,
					localModels: installableModels,
					connectionOptions,
				}),
				connectionId ?? null,
			),
		[defaults, connections, installableModels, connectionOptions, connectionId],
	);
	const localModelCount = catalog.filter(
		(model) => model.localModel !== null,
	).length;
	const { shown, hiddenCount } = limitConnectionCatalogMatches(
		catalog.filter((model) =>
			matchesCatalogSearch(model, filter, normalizedQuery),
		),
	);
	const offersLocalModels =
		!connectionId || connectionId === LOCAL_CONNECTION_ID;
	const huggingFaceCapability = offersLocalModels
		? huggingFaceCapabilityFor(filter)
		: null;

	const assign = async (
		role: ProviderRole,
		selection: ProviderSelection | null,
	) => {
		setError(null);
		try {
			await updateRoleDefault.mutateAsync({ role, selection });
		} catch (saveError) {
			setError(messageOf(saveError, "The default could not be saved."));
		}
	};

	const remove = async (localModel: LocalModelInfo) => {
		setError(null);
		try {
			await deleteLocalModel.mutateAsync(localModel.model_id);
		} catch (deleteError) {
			setError(messageOf(deleteError, "The model could not be deleted."));
		}
	};

	return (
		<section className="block" aria-label="Models">
			<p className="hint">
				{catalogSummary(catalog, localModelCount)}. Search to find any model{" "}
				{connectionId ? "this connection offers" : "your connections offer"}.
			</p>
			<CatalogToolbar
				query={query}
				filter={filter}
				onQueryChange={setQuery}
				onFilterChange={setFilter}
			/>

			{localModels.isPending && <span className="skeleton skeleton-node" />}
			{localModels.isError && (
				<Alert>
					{messageOf(localModels.error, "Could not load local models.")}
				</Alert>
			)}
			{isSearching && connectionCatalogs.status === "loading" && (
				<p className="preview-status" role="status">
					Searching connection catalogs
				</p>
			)}

			{shown.length > 0 ? (
				<Table
					className="catalog-table"
					containerClassName="table-scroll-capped"
				>
					<caption className="sr-only">
						Models across connections, with the roles that use them
					</caption>
					<TableHeader>
						<TableRow>
							<TableHead scope="col" className="sticky-col" icon={Cpu}>
								Model
							</TableHead>
							<TableHead scope="col" icon={Zap}>
								Does
							</TableHead>
							<TableHead scope="col" icon={Users}>
								Used by
							</TableHead>
							<TableHead scope="col" icon={Activity}>
								Status
							</TableHead>
							<TableHead scope="col">
								<span className="sr-only">Actions</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{shown.flatMap((model) => {
							const isAssigning = assigningKey === model.key;
							const row = (
								<CatalogRow
									key={model.key}
									model={model}
									isAssigning={isAssigning}
									canWrite={canWrite}
									writeDisabledReason={writeDisabledReason}
									onToggleAssign={() =>
										setAssigningKey(isAssigning ? null : model.key)
									}
									onDownload={(localModel) =>
										setConfirmRequest({
											modelId: localModel.model_id,
											capability: localModel.capability,
										})
									}
									onDelete={remove}
								/>
							);
							if (!isAssigning) return [row];
							return [
								row,
								<TableRow
									key={`${model.key}-assign`}
									className="catalog-assign-row"
									id={assignPanelId(model)}
								>
									<TableCell colSpan={COLUMN_COUNT}>
										<RoleAssignments
											model={model}
											defaults={defaults}
											connections={connections}
											canWrite={canWrite}
											writeDisabledReason={writeDisabledReason}
											isSaving={updateRoleDefault.isPending}
											onAssign={(role, selection) =>
												void assign(role, selection)
											}
										/>
									</TableCell>
								</TableRow>,
							];
						})}
					</TableBody>
				</Table>
			) : (
				localModels.isSuccess &&
				(isSearching ? (
					<div className="history-empty">
						<p>
							No model matches “{query.trim()}”. Try part of the id, like sonnet
							or minilm.
						</p>
						<Button type="button" variant="text" onClick={() => setQuery("")}>
							<X size={14} aria-hidden="true" />
							Clear search
						</Button>
					</div>
				) : (
					<p className="hint">
						No model in use matches. Search to list every model on offer.
					</p>
				))
			)}

			{hiddenCount > 0 && (
				<p className="hint">
					{hiddenCount} more matches from connection catalogs. Type more of the
					name to narrow the list.
				</p>
			)}
			{connectionCatalogs.status === "ready" &&
				connectionCatalogs.unreachableConnections.length > 0 && (
					<p className="hint">
						Could not list models from{" "}
						{connectionCatalogs.unreachableConnections.join(", ")}.
					</p>
				)}
			{huggingFaceCapability && (
				<CustomModelForm
					capability={huggingFaceCapability}
					onInspect={setConfirmRequest}
				/>
			)}
			{error && <Alert>{error}</Alert>}

			<LocalModelConfirmDialog
				request={confirmRequest}
				canWrite={canWrite}
				onClose={() => setConfirmRequest(null)}
				onStarted={() => setConfirmRequest(null)}
			/>
		</section>
	);
}
