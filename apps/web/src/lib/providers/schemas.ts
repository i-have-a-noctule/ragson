// Wire contract of rag-backend providers (application/providers/schemas.py, api/providers/schemas.py,
// infrastructure/providers/schemas.py): keep in sync.

export type ProviderCapability = 'llm' | 'embedding' | 'decision' | 'rerank';

export type ProviderRole = 'llm' | 'judge_llm' | 'embedding' | 'decision' | 'rerank';

export interface ProviderSelection {
	connection_id: string;
	model: string;
}

export type ProviderSelections = Partial<Record<ProviderRole, ProviderSelection>>;

export interface ProviderProvenance {
	role: string;
	connection_id: string;
	provider_type: string;
	model: string;
	via_fallback: boolean;
}

export type CredentialFieldKind = 'text' | 'secret' | 'url' | 'json_secret';

export interface CredentialFieldView {
	name: string;
	label: string;
	kind: CredentialFieldKind;
	required: boolean;
	environment_variable: string | null;
	placeholder: string | null;
}

export interface ProviderTypeView {
	provider_type: string;
	display_name: string;
	capabilities: ProviderCapability[];
	user_selectable_capabilities: boolean;
	credential_fields: CredentialFieldView[];
	environment_variables: string[];
	supports_live_model_listing: boolean;
	documentation_url: string;
}

export interface ProviderCatalogResponse {
	types: ProviderTypeView[];
	secrets_storage_available: boolean;
	admin_token_configured: boolean;
}

export type ConnectionSource = 'environment' | 'user' | 'builtin';

export type ConnectionState = 'unverified' | 'ok' | 'degraded' | 'failing' | 'locked' | 'unsupported';

export interface ConnectionCheck {
	check_name: string;
	succeeded: boolean;
	model: string | null;
	latency_ms: number | null;
	error: string | null;
}

export interface ConnectionStatus {
	state: ConnectionState;
	checked_at: string | null;
	checks: ConnectionCheck[];
}

export interface ProviderConnectionView {
	connection_id: string;
	provider_type: string;
	provider_display_name: string;
	display_name: string;
	source: ConnectionSource;
	editable: boolean;
	capabilities: ProviderCapability[];
	enabled_capabilities: ProviderCapability[];
	settings: Record<string, string>;
	secret_hints: Record<string, string>;
	status: ConnectionStatus;
	default_for_roles: ProviderRole[];
	created_at: string | null;
	updated_at: string | null;
}

export interface CreateProviderConnectionRequest {
	provider_type: string;
	display_name: string;
	enabled_capabilities: ProviderCapability[];
	settings: Record<string, string>;
	secrets: Record<string, string>;
}

export interface UpdateProviderConnectionRequest {
	display_name?: string;
	enabled_capabilities?: ProviderCapability[];
	settings?: Record<string, string>;
	secrets?: Record<string, string | null>;
}

export type ModelOptionSource = 'catalog' | 'live' | 'local';

export interface ProviderModelOption {
	model: string;
	capability: ProviderCapability;
	source: ModelOptionSource;
	context_window_tokens: number | null;
	input_cost_per_million_tokens: number | null;
	output_cost_per_million_tokens: number | null;
	supports_tool_calling: boolean | null;
	downloaded: boolean | null;
}

export type RoleDefaultSource = 'user' | 'environment' | 'fallback' | 'broken' | 'none';

export interface RoleDefaultsView {
	defaults: Partial<Record<ProviderRole, ProviderSelection | null>>;
	sources: Record<ProviderRole, RoleDefaultSource>;
}

export type LocalModelState = 'not_downloaded' | 'downloading' | 'ready' | 'failed';

export interface LocalModelInfo {
	model_id: string;
	capability: ProviderCapability;
	display_name: string;
	curated: boolean;
	dimensions: number | null;
	max_sequence_tokens: number | null;
	size_bytes: number | null;
	size_is_approximate: boolean;
	languages: string | null;
	license: string | null;
	description: string | null;
	requires_remote_code: boolean;
	remote_code_accepted: boolean;
	state: LocalModelState;
	downloaded_bytes: number | null;
	error: string | null;
	huggingface_url: string;
}

export const ROLE_CAPABILITY: Record<ProviderRole, ProviderCapability> = {
	llm: 'llm',
	judge_llm: 'llm',
	embedding: 'embedding',
	decision: 'decision',
	rerank: 'rerank',
};

export const CAPABILITY_LABELS: Record<ProviderCapability, string> = {
	llm: 'LLM',
	embedding: 'Embedding',
	decision: 'Decision',
	rerank: 'Rerank',
};

export const ROLE_LABELS: Record<ProviderRole, string> = {
	llm: 'LLM',
	judge_llm: 'Judge LLM',
	embedding: 'Embedding',
	decision: 'Decision',
	rerank: 'Rerank',
};

export const PROVIDER_ROLES: ProviderRole[] = ['llm', 'judge_llm', 'embedding', 'decision', 'rerank'];

export const LOCAL_CONNECTION_ID = 'builtin:local';

export type CatalogFilter = 'all' | ProviderCapability;

export type CatalogModelSource = 'role_default' | 'local' | 'connection_catalog';

export interface RoleUsage {
	role: ProviderRole;
	viaFallback: boolean;
}

export interface CatalogModel {
	key: string;
	connectionId: string;
	connectionName: string;
	connectionState: ConnectionState | null;
	model: string;
	capability: ProviderCapability;
	source: CatalogModelSource;
	usedBy: RoleUsage[];
	localModel: LocalModelInfo | null;
}

export interface ConnectionModelOption {
	connectionId: string;
	option: ProviderModelOption;
}

export const CAPABILITY_ROLES: Record<ProviderCapability, ProviderRole[]> = {
	llm: ['llm', 'judge_llm', 'rerank'],
	embedding: ['embedding'],
	decision: ['decision'],
	rerank: ['rerank'],
};
