import type { components } from "@/shared/api/schema.gen";
import { formatInt } from "@/shared/lib/format";
import type {
	DocumentParserInfo,
	DocumentParserName,
	IndexOptions,
} from "./index-options";
import { READY, type Readiness } from "./step-readiness";

type ParseSize = components["schemas"]["ParseSize"];
type FilePages = components["schemas"]["FilePages"];

export type PageCount =
	| { status: "counting" }
	| { status: "failed" }
	| { status: "counted"; files: number; pages: number; cachedPages: number };

export type PageCounts = Partial<Record<DocumentParserName, PageCount>>;

const NO_FILE_TO_READ = "No file that it reads";

const counted = (count: number, noun: string) =>
	`${formatInt(count)} ${noun}${count === 1 ? "" : "s"}`;

export const pageCountOfSize = (size: ParseSize): PageCount => ({
	status: "counted",
	files: size.files,
	pages: size.pages,
	cachedPages: size.cached_pages,
});

/** The pages of files that are not uploaded yet: only the formats the parser reads count. */
export function pageCountOfFiles(
	files: readonly FilePages[],
	parser: DocumentParserInfo,
): PageCount {
	const read = files.filter((file) => parser.formats.includes(file.format));
	return {
		status: "counted",
		files: read.length,
		pages: read.reduce((pages, file) => pages + (file.pages ?? 0), 0),
		cachedPages: 0,
	};
}

/** The files are counted and the parser reads none of them, such as a Markdown file. */
export const readsNoFile = (count: PageCount | undefined): boolean =>
	count?.status === "counted" && count.files === 0;

/** The size of the work of one parser, said before the click that pays for it. */
export function describeParserWork(
	parser: DocumentParserInfo,
	count: PageCount | undefined,
): string {
	if (readsNoFile(count)) return NO_FILE_TO_READ;
	if (!parser.is_paid) return "Free";
	if (!count || count.status === "counting") return "Counting the pages";
	if (count.status === "failed") return "The pages could not be counted";
	const files = counted(count.files, "file");
	if (count.pages === 0) return `Free, already read · ${files}`;
	const cached =
		count.cachedPages > 0
			? `, ${formatInt(count.cachedPages)} already read`
			: "";
	return `${counted(count.pages, "paid page")}${cached} · ${files}`;
}

/** A paid parser waits until its pages are counted, so the click never hides its size. */
export function parserReadiness(
	options: Pick<IndexOptions, "parser">,
	parser: DocumentParserInfo | undefined,
	count: PageCount | undefined,
): Readiness {
	if (!options.parser) return READY;
	if (parser?.unavailable_reason)
		return { ready: false, reason: parser.unavailable_reason };
	if (!parser) return { ready: false, reason: "Loading the parsers." };
	if (readsNoFile(count))
		return {
			ready: false,
			reason: `${parser.label} has no file to read here. Choose another parser.`,
		};
	if (!parser.is_paid) return READY;
	if (count?.status === "counted") return READY;
	return {
		ready: false,
		reason:
			count?.status === "failed"
				? `Count the pages of ${parser.label} again, or choose another parser.`
				: `Counting the pages of ${parser.label}.`,
	};
}

/** The parser choice of a row: its default model first, or no parser at all. */
export const parserChoiceOf = (
	parser: DocumentParserInfo | null,
): Pick<IndexOptions, "parser" | "parser_model"> => ({
	parser: parser?.parser ?? null,
	parser_model: parser?.models[0] ?? null,
});
