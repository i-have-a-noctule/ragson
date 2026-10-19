import { Plus, Search } from 'lucide-react';
import { type SyntheticEvent, useMemo, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { useConnectionCatalogs } from '@/hooks/useConnectionCatalogs';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { LocalModelsState } from '@/hooks/useLocalModels';
import { deleteLocalModel, messageOf, updateRoleDefaults } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { buildCatalog, describeRoleUsage, isModelDefaultFor, matchesCatalogSearch } from '@/lib/providers/catalog';
import {
	CAPABILITY_LABELS,
	CAPABILITY_ROLES,
	type CatalogFilter,
	type CatalogModel,
	type ConnectionModelOption,
	type LocalModelInfo,
	type LocalModelState,
	type ProviderCapability,
	type ProviderConnectionView,
	type ProviderRole,
	type ProviderSelection,
	ROLE_LABELS,
	type RoleDefaultSource,
	type RoleDefaultsView,
} from '@/lib/providers/schemas';
import type { RunStatus } from '@/lib/schemas';
import { LocalModelConfirmDialog, type LocalModelRequest } from './LocalModelConfirmDialog';
import { StatusBadge } from './StatusBadge';

const SEARCH_DEBOUNCE_MS = 250;
const MAX_CONNECTION_CATALOG_MATCHES = 25;
const PERCENT = 100;
const COLUMN_COUNT = 5;

const FILTERS: { filter: CatalogFilter; label: string }[] = [
	{ filter: 'all', label: 'All' },
	{ filter: 'llm', label: CAPABILITY_LABELS.llm },
	{ filter: 'embedding', label: CAPABILITY_LABELS.embedding },
	{ filter: 'rerank', label: CAPABILITY_LABELS.rerank },
	{ filter: 'decision', label: CAPABILITY_LABELS.decision },
];

const NO_LOCAL_MODELS: LocalModelInfo[] = [];
const NO_CONNECTION_OPTIONS: ConnectionModelOption[] = [];

const LOCAL_STATE_LABELS: Record<LocalModelState, string> = {
	not_downloaded: 'Not downloaded',
	downloading: 'Downloading',
	ready: 'Downloaded',
	failed: 'Failed',
};

const LOCAL_STATE_PILL_STATUS: Record<LocalModelState, RunStatus> = {
	not_downloaded: 'pending',
	downloading: 'running',
	ready: 'done',
	failed: 'failed',
};

const SOURCE_LABELS: Record<RoleDefaultSource, string> = {
	user: 'set here',
	environment: 'from environment',
	fallback: 'fallback',
	broken: 'broken, pick another',
	none: 'not set',
};

const FALLBACK_DESCRIPTIONS: Partial<Record<ProviderRole, string>> = {
	judge_llm: 'Uses the LLM connection',
	rerank: 'LLM listwise reranking with the LLM role',
	decision: 'Correctness judge turned off',
};

interface ModelCatalogProps {
	connections: ProviderConnectionView[];
	defaults: RoleDefaultsView;
	localModels: LocalModelsState;
	canWrite: boolean;
	writeDisabledReason: string;
	onAddConnection: () => void;
	onChanged: () => void;
}

function describeCurrentDefault(role: ProviderRole, defaults: RoleDefaultsView, connections: ProviderConnectionView[]): string {
	const selection = defaults.defaults[role];
	if (!selection) return FALLBACK_DESCRIPTIONS[role] ?? 'None';
	const connection = connections.find((candidate) => candidate.connection_id === selection.connection_id);
	return `${connection?.display_name ?? selection.connection_id} · ${selection.model}`;
}

function limitConnectionCatalogMatches(models: CatalogModel[]): { shown: CatalogModel[]; hiddenCount: number } {
	const connectionCatalogMatches = models.filter((model) => model.source === 'connection_catalog');
	const otherMatches = models.filter((model) => model.source !== 'connection_catalog');
	return {
		shown: [...otherMatches, ...connectionCatalogMatches.slice(0, MAX_CONNECTION_CATALOG_MATCHES)],
		hiddenCount: Math.max(0, connectionCatalogMatches.length - MAX_CONNECTION_CATALOG_MATCHES),
	};
}

const assignPanelId = (model: CatalogModel) => `assign-${model.key.replace(/\W+/g, '-')}`;

const huggingFaceCapabilityFor = (filter: CatalogFilter): ProviderCapability | null =>
	filter === 'embedding' || filter === 'rerank' ? filter : null;

const isAwaitingDownload = (model: CatalogModel) =>
	model.localModel !== null && model.localModel.state !== 'ready';

function DownloadProgress({ localModel }: { localModel: LocalModelInfo }) {
	const downloadedBytes = localModel.downloaded_bytes ?? 0;
	const totalBytes = localModel.size_bytes ?? 0;
	const progressPercent = totalBytes ? Math.min(PERCENT, (downloadedBytes / totalBytes) * PERCENT) : 0;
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
				{totalBytes ? ` of ${formatBytes(totalBytes)}` : ''}
			</span>
		</span>
	);
}

function ModelStatus({ model }: { model: CatalogModel }) {
	if (model.localModel) {
		const { state } = model.localModel;
		return (
			<div className="catalog-status">
				<span className="status-pill" data-status={LOCAL_STATE_PILL_STATUS[state]}>
					{state === 'downloading' && <span className="pulse" aria-hidden="true" />}
					{LOCAL_STATE_LABELS[state]}
				</span>
				{state === 'downloading' && <DownloadProgress localModel={model.localModel} />}
				{model.localModel.error && <span className="row-error">{model.localModel.error}</span>}
			</div>
		);
	}
	if (model.source === 'connection_catalog' || !model.connectionState) {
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

function CatalogToolbar({ query, filter, onQueryChange, onFilterChange }: CatalogToolbarProps) {
	return (
		<div className="catalog-toolbar">
			<div className="catalog-search">
				<label className="sr-only" htmlFor="model-catalog-search">
					Search models
				</label>
				<Search aria-hidden="true" />
				<input
					id="model-catalog-search"
					className="field-input"
					type="search"
					placeholder="Search models, for example sonnet or bge"
					autoComplete="off"
					spellCheck={false}
					value={query}
					onChange={(event) => onQueryChange(event.target.value)}
				/>
			</div>
			<div className="segmented" role="radiogroup" aria-label="What the model does">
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

function RoleAssignments({ model, defaults, connections, canWrite, writeDisabledReason, isSaving, onAssign }: RoleAssignmentsProps) {
	const mustDownloadFirst = isAwaitingDownload(model);
	const selection: ProviderSelection = { connection_id: model.connectionId, model: model.model };
	return (
		<div className="catalog-assign">
			<p className="hint">
				Use <code>{model.model}</code> as the default for:
			</p>
			<ul className="role-defaults">
				{CAPABILITY_ROLES[model.capability].map((role) => {
					const isDefault = isModelDefaultFor(model, role, defaults);
					const isSetHere = defaults.sources[role] === 'user';
					return (
						<li key={role} data-source={defaults.sources[role]}>
							<div className="role-defaults-row">
								<span className="role-defaults-role">{ROLE_LABELS[role]}</span>
								<span className="role-defaults-value">{describeCurrentDefault(role, defaults, connections)}</span>
								<span className={defaults.sources[role] === 'broken' ? 'tag tag-warn' : 'tag'}>
									{SOURCE_LABELS[defaults.sources[role]]}
								</span>
								{isDefault && !isSetHere && <span className="tag tag-default">In use</span>}
								{isDefault && isSetHere && (
									<button
										type="button"
										className="text-btn"
										disabled={!canWrite || isSaving}
										title={canWrite ? undefined : writeDisabledReason}
										onClick={() => onAssign(role, null)}
									>
										Use environment default
									</button>
								)}
								{!isDefault && (
									<button
										type="button"
										className="btn btn-link"
										disabled={!canWrite || isSaving || mustDownloadFirst}
										title={canWrite ? undefined : writeDisabledReason}
										onClick={() => onAssign(role, selection)}
									>
										Make default
									</button>
								)}
							</div>
						</li>
					);
				})}
			</ul>
			{mustDownloadFirst && <p className="hint">Download this model before making it a default.</p>}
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
	onDelete: (localModel: LocalModelInfo) => void;
}

function CatalogRow({ model, isAssigning, canWrite, writeDisabledReason, onToggleAssign, onDownload, onDelete }: CatalogRowProps) {
	const { localModel } = model;
	const canDownload = localModel !== null && (localModel.state === 'not_downloaded' || localModel.state === 'failed');
	const isDownloaded = localModel?.state === 'ready';
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	return (
		<tr className={isAssigning ? 'is-assigning' : undefined}>
			<th scope="row" className="sticky-col">
				<span className="strategy-cell">
					<span className="catalog-model-id">{model.model}</span>
					<span className="strategy-id">{model.connectionName}</span>
				</span>
			</th>
			<td>
				<span className="tag">{CAPABILITY_LABELS[model.capability]}</span>
			</td>
			<td>
				{model.usedBy.length > 0 ? (
					<span className="catalog-used-by">{model.usedBy.map(describeRoleUsage).join(', ')}</span>
				) : (
					<span className="hint">Not used</span>
				)}
			</td>
			<td>
				<ModelStatus model={model} />
			</td>
			<td>
				<div className="catalog-actions">
					{canDownload && localModel && (
						<button type="button" className="btn btn-link" disabled={!canWrite} title={writeTitle} onClick={() => onDownload(localModel)}>
							Download
						</button>
					)}
					{!canDownload && localModel?.state !== 'downloading' && (
						<button
							type="button"
							className="text-btn"
							aria-expanded={isAssigning}
							aria-controls={assignPanelId(model)}
							onClick={onToggleAssign}
						>
							Use for
						</button>
					)}
					{isDownloaded && localModel && (
						<button type="button" className="text-btn" disabled={!canWrite} title={writeTitle} onClick={() => onDelete(localModel)}>
							Delete
						</button>
					)}
				</div>
			</td>
		</tr>
	);
}

function CustomModelForm({ capability, onInspect }: { capability: ProviderCapability; onInspect: (request: LocalModelRequest) => void }) {
	const [modelId, setModelId] = useState('');
	const submit = (event: SyntheticEvent) => {
		event.preventDefault();
		if (modelId.trim()) onInspect({ modelId: modelId.trim(), capability });
	};
	return (
		<form className="model-combobox" onSubmit={submit}>
			<label className="sr-only" htmlFor="custom-local-model">
				Hugging Face model id
			</label>
			<input
				id="custom-local-model"
				className="field-input"
				placeholder="organization/model-name"
				spellCheck={false}
				value={modelId}
				onChange={(event) => setModelId(event.target.value)}
			/>
			<button type="submit" className="btn btn-quiet" disabled={!modelId.trim()}>
				Add Hugging Face {CAPABILITY_LABELS[capability].toLowerCase()} model
			</button>
		</form>
	);
}

function catalogSummary(models: CatalogModel[], localModelCount: number): string {
	const remoteInUseCount = models.filter((model) => model.source === 'role_default' && !model.localModel).length;
	const remoteLabel = remoteInUseCount === 1 ? 'remote model' : 'remote models';
	const localLabel = localModelCount === 1 ? 'local model' : 'local models';
	return `${remoteInUseCount} ${remoteLabel} in use, ${localModelCount} ${localLabel} available`;
}

export function ModelCatalog({
	connections,
	defaults,
	localModels,
	canWrite,
	writeDisabledReason,
	onAddConnection,
	onChanged,
}: ModelCatalogProps) {
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<CatalogFilter>('all');
	const [assigningKey, setAssigningKey] = useState<string | null>(null);
	const [confirmRequest, setConfirmRequest] = useState<LocalModelRequest | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const normalizedQuery = useDebouncedValue(query.trim().toLowerCase(), SEARCH_DEBOUNCE_MS);
	const isSearching = normalizedQuery.length > 0;
	const connectionCatalogs = useConnectionCatalogs(connections, isSearching);
	const installableModels = localModels.status === 'ready' ? localModels.models : NO_LOCAL_MODELS;
	const connectionOptions =
		isSearching && connectionCatalogs.status === 'ready' ? connectionCatalogs.options : NO_CONNECTION_OPTIONS;

	const catalog = useMemo(
		() => buildCatalog({ defaults, connections, localModels: installableModels, connectionOptions }),
		[defaults, connections, installableModels, connectionOptions],
	);
	const { shown, hiddenCount } = limitConnectionCatalogMatches(
		catalog.filter((model) => matchesCatalogSearch(model, filter, normalizedQuery)),
	);
	const huggingFaceCapability = huggingFaceCapabilityFor(filter);

	const assign = async (role: ProviderRole, selection: ProviderSelection | null) => {
		setIsSaving(true);
		setError(null);
		try {
			await updateRoleDefaults({ [role]: selection });
			onChanged();
		} catch (saveError) {
			setError(messageOf(saveError, 'The default could not be saved.'));
		} finally {
			setIsSaving(false);
		}
	};

	const remove = async (localModel: LocalModelInfo) => {
		if (!window.confirm(`Delete ${localModel.model_id} from the Hugging Face cache?`)) return;
		setError(null);
		try {
			await deleteLocalModel(localModel.model_id);
			onChanged();
		} catch (deleteError) {
			setError(messageOf(deleteError, 'The model could not be deleted.'));
		}
	};

	return (
		<section className="block" aria-labelledby="model-catalog-title">
			<div className="connections-head">
				<div className="block-head">
					<h2 className="panel-title" id="model-catalog-title">
						Models
					</h2>
					<p className="hint">
						{catalogSummary(catalog, installableModels.length)}. Search to find any model your connections offer.
					</p>
				</div>
				<button
					type="button"
					className="btn btn-link"
					disabled={!canWrite}
					title={canWrite ? undefined : writeDisabledReason}
					onClick={onAddConnection}
				>
					<Plus size={14} aria-hidden="true" />
					Add connection
				</button>
			</div>
			<CatalogToolbar query={query} filter={filter} onQueryChange={setQuery} onFilterChange={setFilter} />

			{localModels.status === 'loading' && <span className="skeleton skeleton-node" />}
			{localModels.status === 'failed' && <Alert>{localModels.message}</Alert>}
			{isSearching && connectionCatalogs.status === 'loading' && (
				<p className="preview-status" role="status">
					Searching connection catalogs
				</p>
			)}

			{shown.length > 0 ? (
				<div className="table-scroll">
					<table className="scoreboard catalog-table">
						<caption className="sr-only">Models across connections, with the roles that use them</caption>
						<thead>
							<tr>
								<th scope="col" className="sticky-col">
									Model
								</th>
								<th scope="col">Does</th>
								<th scope="col">Used by</th>
								<th scope="col">Status</th>
								<th scope="col">
									<span className="sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{shown.flatMap((model) => {
								const isAssigning = assigningKey === model.key;
								const row = (
									<CatalogRow
										key={model.key}
										model={model}
										isAssigning={isAssigning}
										canWrite={canWrite}
										writeDisabledReason={writeDisabledReason}
										onToggleAssign={() => setAssigningKey(isAssigning ? null : model.key)}
										onDownload={(localModel) => setConfirmRequest({ modelId: localModel.model_id, capability: localModel.capability })}
										onDelete={(localModel) => void remove(localModel)}
									/>
								);
								if (!isAssigning) return [row];
								return [
									row,
									<tr key={`${model.key}-assign`} className="catalog-assign-row" id={assignPanelId(model)}>
										<td colSpan={COLUMN_COUNT}>
											<RoleAssignments
												model={model}
												defaults={defaults}
												connections={connections}
												canWrite={canWrite}
												writeDisabledReason={writeDisabledReason}
												isSaving={isSaving}
												onAssign={(role, selection) => void assign(role, selection)}
											/>
										</td>
									</tr>,
								];
							})}
						</tbody>
					</table>
				</div>
			) : (
				localModels.status === 'ready' && (
					<div className="history-empty">
						<p>No model matches “{query.trim()}”. Try part of the id, like sonnet or minilm.</p>
						<button type="button" className="text-btn" onClick={() => setQuery('')}>
							Clear search
						</button>
					</div>
				)
			)}

			{hiddenCount > 0 && (
				<p className="hint">
					{hiddenCount} more matches from connection catalogs. Type more of the name to narrow the list.
				</p>
			)}
			{connectionCatalogs.status === 'ready' && connectionCatalogs.unreachableConnections.length > 0 && (
				<p className="hint">Could not list models from {connectionCatalogs.unreachableConnections.join(', ')}.</p>
			)}
			{huggingFaceCapability && <CustomModelForm capability={huggingFaceCapability} onInspect={setConfirmRequest} />}
			{error && <Alert>{error}</Alert>}

			<LocalModelConfirmDialog
				request={confirmRequest}
				canWrite={canWrite}
				onClose={() => setConfirmRequest(null)}
				onStarted={() => {
					setConfirmRequest(null);
					onChanged();
				}}
			/>
		</section>
	);
}
