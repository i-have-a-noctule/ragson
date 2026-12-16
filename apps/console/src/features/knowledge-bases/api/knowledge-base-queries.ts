import {
	keepPreviousData,
	queryOptions,
	useQueries,
	useQuery,
} from "@tanstack/react-query";

import type { ProviderSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { api, dataOf } from "@/shared/api/client";
import { FAST_POLL_INTERVAL_MS } from "@/shared/api/polling";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import {
	FIRST_PAGE,
	PREVIEW_DEBOUNCE_MS,
	PREVIEW_DOCUMENTS_PER_PAGE,
	WHOLE_DOCUMENT_CHUNKING,
} from "../model/chunking-preview";
import type { EntityGraphSearch } from "../model/entity-graph";
import { holdsSpreadsheetAsset } from "../model/file-routes";
import { readyIndexCount } from "../model/index-catalog";
import {
	DEFAULT_INDEX_OPTIONS,
	type IndexOptions,
	type ParserChoice,
} from "../model/index-options";
import type {
	ChunkingConfig,
	IndexCatalog,
	IndexInfo,
} from "../model/knowledge-base-types";
import { useFileHandling } from "./knowledge-base-draft-queries";

const API_BASE_PATH = "/api";

const encodedPath = (filePath: string) =>
	filePath.split("/").map(encodeURIComponent).join("/");

/** The original bytes of a published file, for a plain download link. */
export const knowledgeBaseOriginalUrl = (
	knowledgeBaseId: string,
	filePath: string,
) =>
	`${API_BASE_PATH}/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/files/${encodedPath(filePath)}/original`;

/** The original bytes of a file of a draft, for a plain download link. */
export const draftOriginalUrl = (knowledgeBaseId: string, filePath: string) =>
	`${API_BASE_PATH}/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/draft/files/${encodedPath(filePath)}/original`;

export const knowledgeBaseKeys = {
	all: ["knowledge-bases"] as const,
	list: () => [...knowledgeBaseKeys.all, "list"] as const,
	organisers: () => [...knowledgeBaseKeys.all, "organisers"] as const,
	fileHandling: () => [...knowledgeBaseKeys.all, "file-handling"] as const,
	chunkers: () => [...knowledgeBaseKeys.all, "chunkers"] as const,
	indexOptions: () => [...knowledgeBaseKeys.all, "index-options"] as const,
	parseSize: (
		knowledgeBaseId: string,
		parser: string,
		parserModel: string | null,
	) =>
		[
			...knowledgeBaseKeys.all,
			"parse-size",
			knowledgeBaseId,
			parser,
			parserModel,
		] as const,
	filePages: (fileIdentities: readonly string[]) =>
		[...knowledgeBaseKeys.all, "file-pages", fileIdentities] as const,
	draft: (knowledgeBaseId: string) =>
		[...knowledgeBaseKeys.all, "draft", knowledgeBaseId] as const,
	draftFile: (knowledgeBaseId: string, filePath: string) =>
		[...knowledgeBaseKeys.draft(knowledgeBaseId), "file", filePath] as const,
	files: (knowledgeBaseId: string) =>
		[...knowledgeBaseKeys.all, "files", knowledgeBaseId] as const,
	file: (knowledgeBaseId: string, filePath: string) =>
		[...knowledgeBaseKeys.files(knowledgeBaseId), filePath] as const,
	vocabulary: (knowledgeBaseId: string) =>
		[...knowledgeBaseKeys.all, "vocabulary", knowledgeBaseId] as const,
	status: (knowledgeBaseId: string, embedding: ProviderSelection | null) =>
		[...knowledgeBaseKeys.all, "status", knowledgeBaseId, embedding] as const,
	indexes: (knowledgeBaseId: string, embedding: ProviderSelection | null) =>
		[...knowledgeBaseKeys.all, "indexes", knowledgeBaseId, embedding] as const,
	indexesOfEveryEmbeddingModel: (knowledgeBaseId: string) =>
		[
			...knowledgeBaseKeys.all,
			"indexes",
			knowledgeBaseId,
			"every-embedding-model",
		] as const,
	entityGraph: (index: EntityGraphSearch) =>
		[
			...knowledgeBaseKeys.all,
			"entity-graph",
			index.knowledgeBaseId,
			index.indexId,
			index.embeddingModel,
			index.vectorStoreConnectionId,
		] as const,
	chunkingPreview: (
		knowledgeBaseId: string,
		chunking: ChunkingConfig,
		page: number,
		embedding: ProviderSelection | null,
		conceptPath: string | null = null,
		options: IndexOptions = DEFAULT_INDEX_OPTIONS,
	) =>
		[
			...knowledgeBaseKeys.all,
			"chunking-preview",
			knowledgeBaseId,
			chunking,
			page,
			embedding,
			conceptPath,
			options,
		] as const,
};

const embeddingQuery = (embedding: ProviderSelection | null) =>
	embedding
		? {
				embedding_connection_id: embedding.connection_id,
				embedding_model: embedding.model,
			}
		: {};

export const knowledgeBasesQueryOptions = () =>
	queryOptions({
		queryKey: knowledgeBaseKeys.list(),
		queryFn: async () => dataOf(await api.GET("/knowledge-bases")),
	});

export const knowledgeBaseFilesQueryOptions = (knowledgeBaseId: string) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.files(knowledgeBaseId),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/files", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
				}),
			),
	});

export const knowledgeBaseFileQueryOptions = (
	knowledgeBaseId: string,
	filePath: string,
) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.file(knowledgeBaseId, filePath),
		queryFn: async () =>
			dataOf(
				await api.GET(
					"/knowledge-bases/{knowledge_base_id}/files/{file_path}",
					{
						params: {
							path: { knowledge_base_id: knowledgeBaseId, file_path: filePath },
						},
					},
				),
			),
		retry: false,
	});

/** The values a retrieval scope can choose: the types, tags, statuses, trust tiers and root folders. */
export const knowledgeBaseVocabularyQueryOptions = (knowledgeBaseId: string) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.vocabulary(knowledgeBaseId),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/vocabulary", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
				}),
			),
	});

export const knowledgeBaseStatusQueryOptions = (
	knowledgeBaseId: string,
	embedding: ProviderSelection | null,
) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.status(knowledgeBaseId, embedding),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/status", {
					params: {
						path: { knowledge_base_id: knowledgeBaseId },
						query: embeddingQuery(embedding),
					},
				}),
			),
	});

/** An index build and an entity graph build both change the rows while they run. */
const indexPollInterval = (indexes: readonly IndexInfo[] | undefined) =>
	indexes?.some(
		(index) =>
			index.status === "building" || index.entity_graph?.status === "building",
	)
		? FAST_POLL_INTERVAL_MS
		: false;

export const indexesQueryOptions = (
	knowledgeBaseId: string,
	embedding: ProviderSelection | null,
) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.indexes(knowledgeBaseId, embedding),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/indexes", {
					params: {
						path: { knowledge_base_id: knowledgeBaseId },
						query: embeddingQuery(embedding),
					},
				}),
			),
		refetchInterval: (query) => indexPollInterval(query.state.data),
	});

/** Every index of a knowledge base, with the embedding model each one was built with. */
export const indexesOfEveryEmbeddingModelQueryOptions = (
	knowledgeBaseId: string,
) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.indexesOfEveryEmbeddingModel(knowledgeBaseId),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/indexes", {
					params: {
						path: { knowledge_base_id: knowledgeBaseId },
						query: { every_embedding_model: true },
					},
				}),
			),
		refetchInterval: (query) => indexPollInterval(query.state.data),
	});

/** The ready indexes of each knowledge base, over every embedding model; a failed load has no count. */
export function useReadyIndexCounts(
	knowledgeBaseIds: readonly string[],
): ReadonlyMap<string, number> {
	return useQueries({
		queries: knowledgeBaseIds.map((knowledgeBaseId) =>
			indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId),
		),
		combine: (results) =>
			new Map(
				results.flatMap((result, position) =>
					result.data
						? [[knowledgeBaseIds[position], readyIndexCount(result.data)]]
						: [],
				),
			),
	});
}

export const chunkingPreviewQueryOptions = (
	knowledgeBaseId: string,
	chunking: ChunkingConfig,
	page: number,
	embedding: ProviderSelection | null,
	conceptPath: string | null = null,
	options: IndexOptions = DEFAULT_INDEX_OPTIONS,
) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.chunkingPreview(
			knowledgeBaseId,
			chunking,
			page,
			embedding,
			conceptPath,
			options,
		),
		queryFn: async () =>
			dataOf(
				await api.POST(
					"/knowledge-bases/{knowledge_base_id}/chunking-preview",
					{
						params: { path: { knowledge_base_id: knowledgeBaseId } },
						body: {
							chunking,
							page,
							documents_per_page: conceptPath ? 1 : PREVIEW_DOCUMENTS_PER_PAGE,
							embedding,
							concept_path: conceptPath,
							options,
						},
					},
				),
			),
		placeholderData: keepPreviousData,
		retry: false,
	});

export function useKnowledgeBases() {
	return useQuery(knowledgeBasesQueryOptions());
}

export function useKnowledgeBaseFiles(knowledgeBaseId: string) {
	return useQuery(knowledgeBaseFilesQueryOptions(knowledgeBaseId));
}

/** Whether the knowledge base holds a spreadsheet, so its indexes choose a table strategy. */
export function useHoldsSpreadsheet(knowledgeBaseId: string): boolean {
	const files = useKnowledgeBaseFiles(knowledgeBaseId);
	const fileHandling = useFileHandling();
	return holdsSpreadsheetAsset(
		files.data ?? [],
		fileHandling.data?.routes ?? [],
	);
}

export function useKnowledgeBaseFile(
	knowledgeBaseId: string,
	filePath: string | null,
) {
	return useQuery({
		...knowledgeBaseFileQueryOptions(knowledgeBaseId, filePath ?? ""),
		enabled: filePath !== null,
	});
}

export function useKnowledgeBaseStatus(
	knowledgeBaseId: string,
	embedding: ProviderSelection | null,
) {
	return useQuery(knowledgeBaseStatusQueryOptions(knowledgeBaseId, embedding));
}

export function useIndexCatalog(knowledgeBaseIds: string[] | undefined): {
	catalog: IndexCatalog;
	isLoaded: boolean;
} {
	const ids = knowledgeBaseIds ?? [];
	return useQueries({
		queries: ids.map((knowledgeBaseId) =>
			indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId),
		),
		combine: (results) => {
			const indexesByKnowledgeBase = new Map<string, IndexInfo[]>();
			const loadErrorsByKnowledgeBase = new Map<string, string>();
			results.forEach((result, position) => {
				const knowledgeBaseId = ids[position];
				if (result.data)
					indexesByKnowledgeBase.set(knowledgeBaseId, result.data);
				else if (result.isError) {
					loadErrorsByKnowledgeBase.set(
						knowledgeBaseId,
						messageOf(result.error, "Could not load indexes."),
					);
				}
			});
			return {
				catalog: {
					knowledgeBaseIds: ids,
					indexesByKnowledgeBase,
					loadErrorsByKnowledgeBase,
				},
				isLoaded:
					knowledgeBaseIds !== undefined &&
					results.every((result) => !result.isPending),
			};
		},
	});
}

export const chunkerCatalogQueryOptions = () =>
	queryOptions({
		queryKey: knowledgeBaseKeys.chunkers(),
		queryFn: async () => dataOf(await api.GET("/knowledge-bases/chunkers")),
		staleTime: Number.POSITIVE_INFINITY,
	});

/**
 * The chunks of one document under a chunking, with the outline and the totals of the knowledge
 * base. It waits until the settings stop changing, so typing a number asks once. With no path it
 * opens the first document.
 */
export function useDocumentChunking(
	knowledgeBaseId: string,
	chunking: ChunkingConfig | null,
	embedding: ProviderSelection | null,
	conceptPath: string | null,
	parser: ParserChoice,
) {
	const requestKey = chunking
		? JSON.stringify({ chunking, embedding, conceptPath, parser })
		: null;
	const settledRequestKey = useDebouncedValue(requestKey, PREVIEW_DEBOUNCE_MS);
	return useQuery({
		...chunkingPreviewQueryOptions(
			knowledgeBaseId,
			chunking ?? WHOLE_DOCUMENT_CHUNKING,
			FIRST_PAGE,
			embedding,
			conceptPath,
			{ ...DEFAULT_INDEX_OPTIONS, ...parser },
		),
		enabled: requestKey !== null && settledRequestKey === requestKey,
	});
}
