import type { IndexInfo } from '../schemas';

export interface SelectableIndex {
	indexId: string;
	description: string;
	chunksByKnowledgeBase: Map<string, number>;
}

export interface IndexCatalog {
	knowledgeBaseIds: string[];
	indexesByKnowledgeBase: ReadonlyMap<string, IndexInfo[]>;
	loadErrorsByKnowledgeBase: ReadonlyMap<string, string>;
}
