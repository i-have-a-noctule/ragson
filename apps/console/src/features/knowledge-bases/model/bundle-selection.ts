import { fileSizeLabel } from "./upload-limits";

const MEBIBYTE = 1024 * 1024;
// Mirror okf_import_max_files and upload_max_total_bytes in ragson_server/config.py::Settings.
export const MAX_BUNDLE_FILES = 5000;
export const MAX_BUNDLE_BYTES = 200 * MEBIBYTE;
export const BUNDLE_ARCHIVE_ACCEPT = ".zip";
const ROOT_INDEX_FILE_NAME = "index.md";
const ARCHIVE_SUFFIX = ".zip";
const PATH_SEPARATOR = "/";
const MAXIMUM_INDEX_DEPTH = 2;

export type BundleSelectionCheck =
	| { ok: true; kind: "archive" | "folder" }
	| { ok: false; message: string };

export const relativePathOf = (file: File) =>
	file.webkitRelativePath || file.name;

const isArchive = (file: File) =>
	file.name.toLowerCase().endsWith(ARCHIVE_SUFFIX);

function hasRootIndex(files: readonly File[]): boolean {
	return files.some((file) => {
		const parts = relativePathOf(file).split(PATH_SEPARATOR);
		return (
			parts.length <= MAXIMUM_INDEX_DEPTH &&
			parts[parts.length - 1] === ROOT_INDEX_FILE_NAME
		);
	});
}

export function checkBundleSelection(
	files: readonly File[],
): BundleSelectionCheck {
	if (files.length === 0)
		return { ok: false, message: "Add a .zip file or choose a folder." };
	const totalBytes = files.reduce((total, file) => total + file.size, 0);
	if (totalBytes > MAX_BUNDLE_BYTES)
		return {
			ok: false,
			message: `The bundle adds up to ${fileSizeLabel(totalBytes)}; the limit is ${fileSizeLabel(MAX_BUNDLE_BYTES)}.`,
		};
	if (files.length === 1 && isArchive(files[0]))
		return { ok: true, kind: "archive" };
	if (files.some(isArchive))
		return { ok: false, message: "Upload one .zip file on its own." };
	if (files.length > MAX_BUNDLE_FILES)
		return {
			ok: false,
			message: `A folder can hold at most ${MAX_BUNDLE_FILES} files.`,
		};
	if (!hasRootIndex(files))
		return {
			ok: false,
			message:
				"The folder has no index.md at its root, so it is not an OKF bundle.",
		};
	return { ok: true, kind: "folder" };
}

export function bundleFormData(
	title: string | null,
	files: readonly File[],
): FormData {
	const form = new FormData();
	if (title) form.append("title", title);
	for (const file of files) {
		form.append("files", file);
		form.append("relative_paths", relativePathOf(file));
	}
	return form;
}

export function bundleSelectionLabel(files: readonly File[]): string {
	if (files.length === 1) return files[0].name;
	const folder = relativePathOf(files[0]).split(PATH_SEPARATOR)[0];
	return `${folder}, ${files.length} files`;
}
