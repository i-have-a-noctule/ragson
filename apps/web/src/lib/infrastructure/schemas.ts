// Wire contract of rag-backend infrastructure (application/infrastructure/schemas.py): keep in sync.
import type { ConnectionCheck, ConnectionSource, ConnectionState, CredentialFieldView } from '@/lib/providers/schemas';

export type InfrastructureKind = 'vector_store' | 'database' | 'graph_store';

export type InfrastructureType =
	| 'chroma'
	| 'qdrant'
	| 'pgvector'
	| 'weaviate'
	| 'pinecone'
	| 'sqlite'
	| 'postgres'
	| 'mongodb'
	| 'neo4j';

export type InfrastructureDefaultSource = 'user' | 'environment' | 'fallback' | 'none';

export interface InfrastructureTypeView {
	infrastructure_type: InfrastructureType;
	kind: InfrastructureKind;
	display_name: string;
	credential_fields: CredentialFieldView[];
	environment_variables: string[];
	documentation_url: string;
	server_product: string;
	minimum_server_version: string | null;
	user_creatable: boolean;
}

export interface InfrastructureCatalogResponse {
	types: InfrastructureTypeView[];
	secrets_storage_available: boolean;
	admin_token_configured: boolean;
}

export interface InfrastructureConnectionStatus {
	state: ConnectionState;
	checked_at: string | null;
	checks: ConnectionCheck[];
}

export interface InfrastructureConnectionView {
	connection_id: string;
	infrastructure_type: InfrastructureType;
	type_display_name: string;
	kind: InfrastructureKind;
	display_name: string;
	source: ConnectionSource;
	editable: boolean;
	active: boolean;
	settings: Record<string, string>;
	secret_hints: Record<string, string>;
	status: InfrastructureConnectionStatus;
	created_at: string | null;
	updated_at: string | null;
}

export interface InfrastructureDefaultsView {
	active: Record<InfrastructureKind, string | null>;
	sources: Record<InfrastructureKind, InfrastructureDefaultSource>;
}

export interface InfrastructureChange {
	defaults: InfrastructureDefaultsView;
	vector_store_reindex_started: boolean;
	database_copy_started: boolean;
}

export type DatabaseCopyState = 'running' | 'succeeded' | 'failed';

export interface DatabaseCopyStatus {
	source_connection_id: string;
	target_connection_id: string;
	state: DatabaseCopyState;
	executions_copied: number;
	datasets_copied: number;
	experiments_copied: number;
	error: string | null;
	started_at: string;
	finished_at: string | null;
}

export interface CreateInfrastructureConnectionRequest {
	infrastructure_type: InfrastructureType;
	display_name: string;
	settings: Record<string, string>;
	secrets: Record<string, string>;
}

export interface UpdateInfrastructureConnectionRequest {
	display_name?: string;
	settings?: Record<string, string>;
	secrets?: Record<string, string | null>;
}

export type ActiveConnectionChanges = Partial<Record<InfrastructureKind, string | null>>;

export const INFRASTRUCTURE_KINDS: InfrastructureKind[] = ['vector_store', 'database', 'graph_store'];

export const KIND_LABELS: Record<InfrastructureKind, string> = {
	vector_store: 'Vector store',
	database: 'App database',
	graph_store: 'Graph store',
};

export const DEFAULT_SOURCE_LABELS: Record<InfrastructureDefaultSource, string> = {
	user: 'set here',
	environment: 'from environment',
	fallback: 'default',
	none: 'not configured',
};
