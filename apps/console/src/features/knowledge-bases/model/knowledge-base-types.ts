import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type KnowledgeBaseInfo = Schemas["KnowledgeBaseInfo"];
export type KnowledgeBaseDetails = Schemas["KnowledgeBaseDetails"];
export type TextLanguage = Schemas["TextLanguage"];
export type KnowledgeBaseStatus = Schemas["KnowledgeBaseStatus"];
export type IngestionReport = Schemas["IngestionReport"];
export type IndexInfo = Schemas["IndexInfo"];
export type IndexReference = Schemas["IndexReference"];
export type IndexStatus = Schemas["IndexStatus"];
export type IndexBuildRequest = Schemas["IndexBuildRequest"];
export type ChunkerName = Schemas["ChunkerName"];
export type ChunkerCatalog = Schemas["ChunkerCatalog"];
export type ChunkingParameterSpec = ChunkerCatalog["parameters"][number];
export type ChunkingConfig = IndexBuildRequest["chunking"];
export type ChunkContextMode = Schemas["ChunkContextMode"];
export type ChunkingPreview = Schemas["ChunkingPreview"];
export type ChunkPreview = Schemas["ChunkPreview"];
export type ChunkSizeBucket = Schemas["ChunkSizeBucket"];
export type ChunkSizeSummary = Schemas["ChunkSizeSummary"];
export type DocumentChunkingPreview = Schemas["DocumentChunkingPreview"];
export type DocumentOutline = Schemas["DocumentOutline"];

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
