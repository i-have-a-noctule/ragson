import type { ProviderSelection } from "@/features/providers";
import type { ParserChoice } from "./index-options";
import type { BundleComposerName } from "./knowledge-base-draft-types";

const MEBIBYTE = 1024 * 1024;
const KIBIBYTE = 1024;
const MEGABYTE_DECIMAL_PLACES = 1;
const SMALLEST_SHOWN_KILOBYTES = 1;
// Mirror the upload defaults of ragson_server/config.py::Settings; the server enforces its own values.
export const MAX_FILE_BYTES = 25 * MEBIBYTE;
export const MAX_FILES = 50;
export const MAX_TOTAL_BYTES = 200 * MEBIBYTE;

// Mirrors EXTENSION_FORMATS in ragson_sdk/conversion/formats.py.
const ACCEPTED_EXTENSIONS = [
	"pdf",
	"doc",
	"docm",
	"docx",
	"odt",
	"rtf",
	"epub",
	"ppt",
	"pps",
	"pot",
	"pptx",
	"pptm",
	"ppsx",
	"ppsm",
	"odp",
	"xls",
	"xlsb",
	"xlsx",
	"xlsm",
	"ods",
	"csv",
	"html",
	"htm",
	"md",
	"markdown",
	"txt",
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"tif",
	"tiff",
	"bmp",
] as const;

export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map(
	(extension) => `.${extension}`,
).join(",");

const acceptedExtensions: ReadonlySet<string> = new Set(ACCEPTED_EXTENSIONS);

/**
 * The path of the uploaded file behind a document. Each upload gets a metadata file with `.md` after
 * its full name ("prices.csv.md"); a document of an imported bundle has no upload and keeps its path.
 */
export function uploadedPathOf(conceptPath: string): string {
	const withoutSuffix = conceptPath.replace(/\.md$/, "");
	const extension = withoutSuffix.split("/").at(-1)?.split(".").slice(1).at(-1);
	return extension && acceptedExtensions.has(extension.toLowerCase())
		? withoutSuffix
		: conceptPath;
}

export type UploadSelectionCheck =
	| { ok: true }
	| { ok: false; message: string };

const extensionOf = (fileName: string) =>
	fileName.includes(".") ? (fileName.split(".").pop() ?? "").toLowerCase() : "";

export function fileSizeLabel(byteCount: number): string {
	if (byteCount >= MEBIBYTE)
		return `${(byteCount / MEBIBYTE).toFixed(MEGABYTE_DECIMAL_PLACES)} MB`;
	return `${Math.max(SMALLEST_SHOWN_KILOBYTES, Math.round(byteCount / KIBIBYTE))} KB`;
}

export function checkUploadSelection(
	files: readonly File[],
): UploadSelectionCheck {
	if (files.length === 0)
		return { ok: false, message: "Add at least one document." };
	if (files.length > MAX_FILES)
		return {
			ok: false,
			message: `Upload at most ${MAX_FILES} files at a time.`,
		};
	const unsupported = files.find(
		(file) => !acceptedExtensions.has(extensionOf(file.name)),
	);
	if (unsupported)
		return {
			ok: false,
			message: `${unsupported.name} is not a supported format.`,
		};
	const oversized = files.find((file) => file.size > MAX_FILE_BYTES);
	if (oversized)
		return {
			ok: false,
			message: `${oversized.name} is larger than ${fileSizeLabel(MAX_FILE_BYTES)}.`,
		};
	const totalBytes = files.reduce((total, file) => total + file.size, 0);
	if (totalBytes > MAX_TOTAL_BYTES)
		return {
			ok: false,
			message: `The files add up to ${fileSizeLabel(totalBytes)}; the limit is ${fileSizeLabel(MAX_TOTAL_BYTES)}.`,
		};
	return { ok: true };
}

export function uploadFormData(
	title: string | null,
	files: readonly File[],
	composer: BundleComposerName | null = null,
	languageModel: ProviderSelection | null = null,
	parser: ParserChoice = {},
): FormData {
	const form = new FormData();
	if (title) form.append("title", title);
	if (composer) form.append("composer", composer);
	// The server reads the agent model as two form fields (requested_language_model_selection).
	if (languageModel) {
		form.append("llm_connection_id", languageModel.connection_id);
		form.append("llm_model", languageModel.model);
	}
	if (parser.parser) form.append("parser", parser.parser);
	if (parser.parser_model) form.append("parser_model", parser.parser_model);
	for (const file of files) form.append("files", file);
	return form;
}
