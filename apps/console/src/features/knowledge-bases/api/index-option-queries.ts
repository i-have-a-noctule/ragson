import { queryOptions, useQueries, useQuery } from "@tanstack/react-query";
import { api, dataOf } from "@/shared/api/client";
import {
	type PageCount,
	type PageCounts,
	pageCountOfFiles,
	pageCountOfSize,
} from "../model/document-parser";
import type {
	DocumentParserInfo,
	DocumentParserName,
	IndexOptionCatalog,
	IndexOptions,
} from "../model/index-options";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

export const indexOptionsQueryOptions = () =>
	queryOptions({
		queryKey: knowledgeBaseKeys.indexOptions(),
		queryFn: async () =>
			dataOf(await api.GET("/knowledge-bases/index-options")),
	});

export const useIndexOptionCatalog = () => useQuery(indexOptionsQueryOptions());

const parseSizeQueryOptions = (
	knowledgeBaseId: string,
	parser: DocumentParserName,
	parserModel: string | null,
) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.parseSize(knowledgeBaseId, parser, parserModel),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/parse-size", {
					params: {
						path: { knowledge_base_id: knowledgeBaseId },
						query: { parser, parser_model: parserModel },
					},
				}),
			),
		retry: false,
	});

const countableParsers = (
	catalog: IndexOptionCatalog | undefined,
): DocumentParserInfo[] =>
	(catalog?.parsers ?? []).filter((parser) => !parser.unavailable_reason);

const settledCount = <Data>(
	result: { data: Data | undefined; isError: boolean },
	countOf: (data: Data) => PageCount,
): PageCount => {
	if (result.data !== undefined) return countOf(result.data);
	return { status: result.isError ? "failed" : "counting" };
};

/** The files and pages every connected parser still has to read in a knowledge base. */
export function useParsePageCounts(
	knowledgeBaseId: string,
	catalog: IndexOptionCatalog | undefined,
	chosen: IndexOptions,
): PageCounts {
	const parsers = countableParsers(catalog);
	return useQueries({
		queries: parsers.map((parser) =>
			parseSizeQueryOptions(
				knowledgeBaseId,
				parser.parser,
				chosen.parser === parser.parser
					? (chosen.parser_model ?? null)
					: (parser.models[0] ?? null),
			),
		),
		combine: (results) =>
			Object.fromEntries(
				results.map((result, position) => [
					parsers[position].parser,
					settledCount(result, pageCountOfSize),
				]),
			),
	});
}

const fileIdentity = (file: File) =>
	`${file.name}:${file.size}:${file.lastModified}`;

/** The pages of files that are not uploaded yet, counted once for every connected parser. */
export function useUploadPageCounts(
	files: readonly File[],
	catalog: IndexOptionCatalog | undefined,
): PageCounts {
	const parsers = countableParsers(catalog);
	const pages = useQuery({
		queryKey: knowledgeBaseKeys.filePages(files.map(fileIdentity)),
		queryFn: async () =>
			dataOf(
				await api.POST("/knowledge-bases/file-pages", {
					// Same multipart cast as useStartDraft: File objects go out as they are.
					body: { files: files as unknown as string[] },
					bodySerializer: () => {
						const form = new FormData();
						for (const file of files) form.append("files", file);
						return form;
					},
				}),
			),
		enabled: parsers.length > 0 && files.length > 0,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});
	return Object.fromEntries(
		parsers.map((parser) => [
			parser.parser,
			settledCount(pages, (filePages) => pageCountOfFiles(filePages, parser)),
		]),
	);
}
