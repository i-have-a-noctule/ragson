import type { DatasetFile } from "../model/dataset-types";

const EXPORT_INDENT_SPACES = 2;

export function downloadTextFile(text: string, fileName: string, type: string) {
	const fileUrl = URL.createObjectURL(new Blob([text], { type }));
	const downloadLink = document.createElement("a");
	downloadLink.href = fileUrl;
	downloadLink.download = fileName;
	downloadLink.click();
	URL.revokeObjectURL(fileUrl);
}

export function downloadDatasetFile(
	datasetFile: DatasetFile,
	fileName: string,
) {
	downloadTextFile(
		JSON.stringify(datasetFile, null, EXPORT_INDENT_SPACES),
		fileName,
		"application/json",
	);
}
