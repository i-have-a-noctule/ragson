import type {
	Dataset,
	DatasetCase,
	DatasetCaseDraft,
	DatasetCasePatch,
	DatasetDraft,
	DatasetFile,
	DatasetPatch,
	DatasetSummary,
} from './datasets/schemas';
import { ApiError } from './errors';
import type {
	Experiment,
	ExperimentComparison,
	ExperimentRequest,
	ExperimentSubmission,
	ExperimentSummary,
} from './experiments/schemas';
import type {
	ConnectionStatus,
	CreateProviderConnectionRequest,
	LocalModelInfo,
	ProviderCapability,
	ProviderCatalogResponse,
	ProviderConnectionView,
	ProviderModelOption,
	ProviderRole,
	ProviderSelection,
	RoleDefaultsView,
	UpdateProviderConnectionRequest,
} from './providers/schemas';
import type {
	ActiveConnectionChanges,
	CreateInfrastructureConnectionRequest,
	DatabaseCopyStatus,
	InfrastructureCatalogResponse,
	InfrastructureChange,
	InfrastructureConnectionStatus,
	InfrastructureConnectionView,
	InfrastructureDefaultsView,
	UpdateInfrastructureConnectionRequest,
} from './infrastructure/schemas';
import type {
	BatchJobSnapshot,
	BatchRequest,
	BatchSubmission,
	ChunkingConfig,
	ChunkingPreview,
	ExecutionRecord,
	ExecutionSummary,
	HealthStatus,
	IndexBuildRequest,
	IndexBuildSubmission,
	IndexInfo,
	KnowledgeBaseInfo,
	StrategyParameterCatalog,
} from './schemas';

const API_BASE_PATH = '/api';
const NETWORK_FAILURE_STATUS = 0;
const FIRST_SERVER_ERROR_STATUS = 500;
const HTTP_NOT_FOUND = 404;
const UNREACHABLE_MESSAGE =
	'Could not reach rag-backend. Check that uvicorn is running and that RAG_API_URL points at it.';
const NOT_RAG_BACKEND_MESSAGE = 'The service behind RAG_API_URL is not rag-backend.';
const UNKNOWN_ROUTE_DETAIL = 'Not Found';
const OUTDATED_BACKEND_MESSAGE =
	'rag-backend does not know this endpoint, so it is probably running older code. Restart it and try again.';

function describeValidationIssue(issue: unknown): string {
	const issueMessage = (issue as { msg?: unknown } | null)?.msg;
	return typeof issueMessage === 'string' ? issueMessage : JSON.stringify(issue);
}

function describeErrorBody(body: unknown): string | null {
	const hasDetail = typeof body === 'object' && body !== null && 'detail' in body;
	if (!hasDetail) return null;
	const { detail } = body as { detail: unknown };
	if (typeof detail === 'string') return detail;
	if (!Array.isArray(detail)) return null;
	return detail.map(describeValidationIssue).join('. ');
}

function describeFailedResponse(response: Response, body: unknown): string {
	const detailMessage = describeErrorBody(body);
	const isUnknownRoute =
		response.status === HTTP_NOT_FOUND && detailMessage === UNKNOWN_ROUTE_DETAIL;
	if (isUnknownRoute) return OUTDATED_BACKEND_MESSAGE;
	if (detailMessage !== null) return detailMessage;
	const proxyCouldNotReachBackend = response.status >= FIRST_SERVER_ERROR_STATUS && body === null;
	if (proxyCouldNotReachBackend) return UNREACHABLE_MESSAGE;
	return `The backend answered with status ${response.status}.`;
}

async function fetchFromBackend(path: string, init?: RequestInit): Promise<Response> {
	try {
		return await fetch(`${API_BASE_PATH}${path}`, {
			...init,
			headers: { 'content-type': 'application/json', ...init?.headers },
		});
	} catch {
		throw new ApiError(UNREACHABLE_MESSAGE, NETWORK_FAILURE_STATUS);
	}
}

const HTTP_NO_CONTENT = 204;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetchFromBackend(path, init);
	if (response.status === HTTP_NO_CONTENT) return undefined as T;
	const body: unknown = await response.json().catch(() => null);
	if (!response.ok) throw new ApiError(describeFailedResponse(response, body), response.status);
	return body as T;
}

export async function getHealth(): Promise<HealthStatus> {
	const health = await request<HealthStatus>('/health');
	const isRagBackendHealth =
		typeof health?.vector_store === 'boolean' &&
		typeof health?.database === 'boolean' &&
		(typeof health?.graph_store === 'boolean' || health?.graph_store === null);
	if (!isRagBackendHealth) throw new ApiError(NOT_RAG_BACKEND_MESSAGE, NETWORK_FAILURE_STATUS);
	return health;
}

export const listKnowledgeBases = () => request<KnowledgeBaseInfo[]>('/knowledge-bases');

export const submitBatch = (batch: BatchRequest) =>
	request<BatchSubmission>('/rag/batch', { method: 'POST', body: JSON.stringify(batch) });

export const listStrategyParameters = () =>
	request<StrategyParameterCatalog[]>('/rag/strategies/parameters');

export const getBatch = (jobId: string) =>
	request<BatchJobSnapshot>(`/rag/batch/${encodeURIComponent(jobId)}`);

export const listExecutions = () => request<ExecutionSummary[]>('/history');

export const getExecution = (executionId: string) =>
	request<ExecutionRecord>(`/history/${encodeURIComponent(executionId)}`);

const knowledgeBaseIndexesPath = (knowledgeBaseId: string) =>
	`/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/indexes`;

function embeddingQuery(embedding: ProviderSelection | null | undefined): string {
	if (!embedding) return '';
	const query = new URLSearchParams({
		embedding_connection_id: embedding.connection_id,
		embedding_model: embedding.model,
	});
	return `?${query.toString()}`;
}

export const listIndexes = (knowledgeBaseId: string, embedding?: ProviderSelection | null) =>
	request<IndexInfo[]>(`${knowledgeBaseIndexesPath(knowledgeBaseId)}${embeddingQuery(embedding)}`);

export const buildIndex = (knowledgeBaseId: string, build: IndexBuildRequest) =>
	request<IndexBuildSubmission>(knowledgeBaseIndexesPath(knowledgeBaseId), {
		method: 'POST',
		body: JSON.stringify(build),
	});

export const deleteIndex = (knowledgeBaseId: string, indexId: string, embedding?: ProviderSelection | null) =>
	request<void>(
		`${knowledgeBaseIndexesPath(knowledgeBaseId)}/${encodeURIComponent(indexId)}${embeddingQuery(embedding)}`,
		{ method: 'DELETE' },
	);

const knowledgeBasePath = (knowledgeBaseId: string) =>
	`/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}`;

export const previewChunking = (
	knowledgeBaseId: string,
	chunking: ChunkingConfig,
	page: number,
	embedding?: ProviderSelection | null,
) =>
	request<ChunkingPreview>(`${knowledgeBasePath(knowledgeBaseId)}/chunking-preview`, {
		method: 'POST',
		body: JSON.stringify(embedding ? { chunking, page, embedding } : { chunking, page }),
	});

const connectionPath = (connectionId: string) => `/providers/connections/${encodeURIComponent(connectionId)}`;

const jsonBody = (payload: unknown): RequestInit => ({ body: JSON.stringify(payload) });

export const getProviderCatalog = () => request<ProviderCatalogResponse>('/providers/types');

export const listProviderConnections = () => request<ProviderConnectionView[]>('/providers/connections');

export const createProviderConnection = (connection: CreateProviderConnectionRequest) =>
	request<ProviderConnectionView>('/providers/connections', { method: 'POST', ...jsonBody(connection) });

export const updateProviderConnection = (connectionId: string, changes: UpdateProviderConnectionRequest) =>
	request<ProviderConnectionView>(connectionPath(connectionId), { method: 'PATCH', ...jsonBody(changes) });

export const deleteProviderConnection = (connectionId: string) =>
	request<void>(connectionPath(connectionId), { method: 'DELETE' });

export const testProviderConnection = (connectionId: string, models: Partial<Record<ProviderCapability, string>> = {}) =>
	request<ConnectionStatus>(`${connectionPath(connectionId)}/test`, { method: 'POST', ...jsonBody({ models }) });

export function listConnectionModels(connectionId: string, capability: ProviderCapability, live: boolean) {
	const query = new URLSearchParams({ capability, live: String(live) });
	return request<ProviderModelOption[]>(`${connectionPath(connectionId)}/models?${query.toString()}`);
}

export const getRoleDefaults = () => request<RoleDefaultsView>('/providers/defaults');

export const updateRoleDefaults = (defaults: Partial<Record<ProviderRole, ProviderSelection | null>>) =>
	request<RoleDefaultsView>('/providers/defaults', { method: 'PUT', ...jsonBody({ defaults }) });

export function listLocalModels(capability?: ProviderCapability) {
	const query = capability ? `?${new URLSearchParams({ capability }).toString()}` : '';
	return request<LocalModelInfo[]>(`/providers/local-models${query}`);
}

export const inspectLocalModel = (modelId: string, capability: ProviderCapability) =>
	request<LocalModelInfo>('/providers/local-models/inspect', {
		method: 'POST',
		...jsonBody({ model_id: modelId, capability }),
	});

export const downloadLocalModel = (modelId: string, capability: ProviderCapability, acceptRemoteCode: boolean) =>
	request<LocalModelInfo>('/providers/local-models/download', {
		method: 'POST',
		...jsonBody({ model_id: modelId, capability, accept_remote_code: acceptRemoteCode }),
	});

export const deleteLocalModel = (modelId: string) =>
	request<void>(`/providers/local-models?${new URLSearchParams({ model_id: modelId }).toString()}`, {
		method: 'DELETE',
	});

const infrastructureConnectionPath = (connectionId: string) =>
	`/infrastructure/connections/${encodeURIComponent(connectionId)}`;

export const getInfrastructureCatalog = () => request<InfrastructureCatalogResponse>('/infrastructure/types');

export const listInfrastructureConnections = () =>
	request<InfrastructureConnectionView[]>('/infrastructure/connections');

export const createInfrastructureConnection = (connection: CreateInfrastructureConnectionRequest) =>
	request<InfrastructureConnectionView>('/infrastructure/connections', { method: 'POST', ...jsonBody(connection) });

export const updateInfrastructureConnection = (connectionId: string, changes: UpdateInfrastructureConnectionRequest) =>
	request<InfrastructureConnectionView>(infrastructureConnectionPath(connectionId), {
		method: 'PATCH',
		...jsonBody(changes),
	});

export const deleteInfrastructureConnection = (connectionId: string) =>
	request<void>(infrastructureConnectionPath(connectionId), { method: 'DELETE' });

export const testInfrastructureConnection = (connectionId: string) =>
	request<InfrastructureConnectionStatus>(`${infrastructureConnectionPath(connectionId)}/test`, { method: 'POST' });

export const getInfrastructureDefaults = () => request<InfrastructureDefaultsView>('/infrastructure/defaults');

export const updateInfrastructureDefaults = (active: ActiveConnectionChanges, copyDatabaseData = false) =>
	request<InfrastructureChange>('/infrastructure/defaults', {
		method: 'PUT',
		...jsonBody({ active, copy_database_data: copyDatabaseData }),
	});

export const getDatabaseCopyStatus = () => request<DatabaseCopyStatus | null>('/infrastructure/database-copy');

const datasetPath = (datasetId: string) => `/datasets/${encodeURIComponent(datasetId)}`;

const datasetCasePath = (datasetId: string, caseId: string) =>
	`${datasetPath(datasetId)}/cases/${encodeURIComponent(caseId)}`;

export function listDatasets(knowledgeBaseId: string | null = null) {
	const query = knowledgeBaseId ? `?${new URLSearchParams({ knowledge_base_id: knowledgeBaseId })}` : '';
	return request<DatasetSummary[]>(`/datasets${query}`);
}

export const getDataset = (datasetId: string) => request<Dataset>(datasetPath(datasetId));

export const createDataset = (draft: DatasetDraft) =>
	request<Dataset>('/datasets', { method: 'POST', ...jsonBody(draft) });

export const importDataset = (datasetFile: DatasetFile) =>
	request<Dataset>('/datasets/import', { method: 'POST', ...jsonBody(datasetFile) });

export const exportDataset = (datasetId: string) => request<DatasetFile>(`${datasetPath(datasetId)}/export`);

export const updateDataset = (datasetId: string, patch: DatasetPatch) =>
	request<Dataset>(datasetPath(datasetId), { method: 'PATCH', ...jsonBody(patch) });

export const deleteDataset = (datasetId: string) => request<void>(datasetPath(datasetId), { method: 'DELETE' });

export const assignDatasetKnowledgeBases = (datasetId: string, knowledgeBaseIds: string[]) =>
	request<Dataset>(`${datasetPath(datasetId)}/knowledge-bases`, {
		method: 'PUT',
		...jsonBody({ knowledge_base_ids: knowledgeBaseIds }),
	});

export const addDatasetCase = (datasetId: string, draft: DatasetCaseDraft) =>
	request<DatasetCase>(`${datasetPath(datasetId)}/cases`, { method: 'POST', ...jsonBody(draft) });

export const updateDatasetCase = (datasetId: string, caseId: string, patch: DatasetCasePatch) =>
	request<DatasetCase>(datasetCasePath(datasetId, caseId), { method: 'PATCH', ...jsonBody(patch) });

export const deleteDatasetCase = (datasetId: string, caseId: string) =>
	request<void>(datasetCasePath(datasetId, caseId), { method: 'DELETE' });

const experimentPath = (experimentId: string) => `/experiments/${encodeURIComponent(experimentId)}`;

export const submitExperiment = (experimentRequest: ExperimentRequest) =>
	request<ExperimentSubmission>('/experiments', { method: 'POST', ...jsonBody(experimentRequest) });

export const listExperiments = () => request<ExperimentSummary[]>('/experiments');

export const getExperiment = (experimentId: string) => request<Experiment>(experimentPath(experimentId));

export const compareExperiments = (experimentId: string, baselineExperimentId: string) =>
	request<ExperimentComparison>(
		`${experimentPath(experimentId)}/comparison?${new URLSearchParams({ baseline_experiment_id: baselineExperimentId })}`,
	);

export const messageOf = (error: unknown, fallback: string) =>
	error instanceof ApiError ? error.message : fallback;
