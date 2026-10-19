import type { KnowledgeBaseInfo, StrategyParameterCatalog, StrategyParameterOverrides } from '@/lib/schemas';

export type HealthState = 'checking' | 'ok' | 'degraded' | 'down';

export interface BackendHealth {
	state: HealthState;
	text: string;
}

export type KnowledgeBasesState =
	| { status: 'loading' }
	| { status: 'ready'; knowledgeBases: KnowledgeBaseInfo[] }
	| { status: 'failed'; message: string };

export type ParameterCatalogState =
	| { status: 'loading' }
	| { status: 'ready'; catalogs: StrategyParameterCatalog[] }
	| { status: 'failed'; message: string };

export interface ParameterCatalog {
	state: ParameterCatalogState;
	overrides: StrategyParameterOverrides;
}
