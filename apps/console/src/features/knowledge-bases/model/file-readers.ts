import type { components } from "@/shared/api/schema.gen";
import { formatInt } from "@/shared/lib/format";
import type { DocumentParserInfo, DocumentParserName } from "./index-options";
import type { DraftTreeEntry } from "./knowledge-base-draft-types";

type DocumentFormat = components["schemas"]["DocumentFormat"];

export type FileKind = "text" | "html" | "pdf" | "office" | "image" | "table";

/** Who reads one kind of file of the knowledge base, and with what. */
export interface FileReader {
	kind: FileKind;
	files: string;
	/** The parser whose mark shows; null when a library or nobody reads the files. */
	parser: DocumentParserName | null;
	reader: string;
	detail: string;
	isSkipped: boolean;
}

/** The library, the service or the model behind each parser. */
export const PARSER_TECHNOLOGY: Record<DocumentParserName, string> = {
	text_layer: "anydoc, markdownify",
	docling: "Docling Serve, RapidOCR or EasyOCR",
	vision: "PDFium, then your vision model",
	mistral_ocr: "mistral-ocr-latest",
	llamaparse: "LlamaCloud, 3 tiers",
	azure_document_intelligence: "prebuilt-layout",
};

const KIND_OF_FORMAT: Record<DocumentFormat, FileKind> = {
	markdown: "text",
	text: "text",
	html: "html",
	pdf: "pdf",
	doc: "office",
	docx: "office",
	odt: "office",
	rtf: "office",
	epub: "office",
	ppt: "office",
	pptx: "office",
	odp: "office",
	image: "image",
	csv: "table",
	xls: "table",
	xlsx: "table",
	ods: "table",
};

const KIND_ORDER: readonly FileKind[] = [
	"text",
	"pdf",
	"office",
	"html",
	"image",
	"table",
];

const KIND_NOUNS: Record<FileKind, readonly [string, string]> = {
	text: ["Markdown or text file", "Markdown or text files"],
	html: ["HTML page", "HTML pages"],
	pdf: ["PDF", "PDFs"],
	office: ["office file", "office files"],
	image: ["image", "images"],
	table: ["spreadsheet", "spreadsheets"],
};

type Reading = Omit<FileReader, "kind" | "files">;

const library = (reader: string, detail: string): Reading => ({
	parser: null,
	reader,
	detail,
	isSkipped: false,
});

/** Mirrors get_document_converter in apps/server/src/ragson_server/composition.py. */
const TEXT_LAYER_READINGS: Record<FileKind, Reading> = {
	text: library("No parser", "Already text, used as it is"),
	html: library("markdownify", "Runs on your server"),
	pdf: library("anydoc", "A library of Firecrawl, runs on your server"),
	office: library("anydoc", "A library of Firecrawl, runs on your server"),
	image: {
		parser: null,
		reader: "Skipped",
		detail: "Needs a parser that reads images",
		isSkipped: true,
	},
	table: library("anydoc", "The same tables in every index"),
};

const formatOf = (entry: DraftTreeEntry): DocumentFormat =>
	entry.format ?? "markdown";

/**
 * Groups the files of a knowledge base by who reads them. An imported bundle holds no uploaded
 * file, so its concepts are the files. A format the parser does not read keeps the text layer.
 */
export function fileReadersOf(
	entries: readonly DraftTreeEntry[],
	parser: DocumentParserInfo | undefined,
): FileReader[] {
	const assets = entries.filter((entry) => entry.kind === "asset");
	const files =
		assets.length > 0
			? assets
			: entries.filter((entry) => entry.kind === "concept");
	const ownParser = parser?.parser === "text_layer" ? undefined : parser;
	return KIND_ORDER.flatMap((kind) => {
		const group = files.filter(
			(entry) => KIND_OF_FORMAT[formatOf(entry)] === kind,
		);
		if (group.length === 0) return [];
		const isReadByParser =
			ownParser !== undefined &&
			group.every((entry) => ownParser.formats.includes(formatOf(entry)));
		const withoutText = group.filter((entry) => entry.parsed === false).length;
		const reading: Reading = isReadByParser
			? {
					parser: ownParser.parser,
					reader: ownParser.label,
					detail: PARSER_TECHNOLOGY[ownParser.parser],
					isSkipped: false,
				}
			: kind === "pdf" && withoutText > 0
				? {
						...TEXT_LAYER_READINGS.pdf,
						isSkipped: withoutText === group.length,
						reader: withoutText === group.length ? "Skipped" : "anydoc",
						detail: `${formatInt(withoutText)} without text. A scan needs a parser with OCR`,
					}
				: TEXT_LAYER_READINGS[kind];
		const [singular, plural] = KIND_NOUNS[kind];
		return [
			{
				kind,
				files: `${formatInt(group.length)} ${group.length === 1 ? singular : plural}`,
				...reading,
			},
		];
	});
}

/** The uploaded files that the text layer found no text in, such as a scan. */
export const pathsWithoutTextOf = (
	entries: readonly DraftTreeEntry[],
): ReadonlySet<string> =>
	new Set(
		entries
			.filter((entry) => entry.kind === "asset" && entry.parsed === false)
			.map((entry) => entry.path),
	);
