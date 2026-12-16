import type { DocumentParserName } from "./index-options";
import type { DraftTreeEntry } from "./knowledge-base-draft-types";

/** The library, the service or the model behind each parser. */
export const PARSER_TECHNOLOGY: Record<DocumentParserName, string> = {
	text_layer: "anydoc, markdownify",
	docling: "Docling Serve, RapidOCR or EasyOCR",
	vision: "PDFium, then your vision model",
	mistral_ocr: "mistral-ocr-latest",
	llamaparse: "LlamaCloud, 3 tiers",
	azure_document_intelligence: "prebuilt-layout",
};

/** The uploaded files that the text layer found no text in, such as a scan. */
export const pathsWithoutTextOf = (
	entries: readonly DraftTreeEntry[],
): ReadonlySet<string> =>
	new Set(
		entries
			.filter((entry) => entry.kind === "asset" && entry.parsed === false)
			.map((entry) => entry.path),
	);
