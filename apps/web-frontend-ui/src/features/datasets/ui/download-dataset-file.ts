import type { DatasetFile } from "../model/dataset-types";

const EXPORT_INDENT_SPACES = 2;

export function downloadDatasetFile(
	datasetFile: DatasetFile,
	fileName: string,
) {
	const fileUrl = URL.createObjectURL(
		new Blob([JSON.stringify(datasetFile, null, EXPORT_INDENT_SPACES)], {
			type: "application/json",
		}),
	);
	const downloadLink = document.createElement("a");
	downloadLink.href = fileUrl;
	downloadLink.download = fileName;
	downloadLink.click();
	URL.revokeObjectURL(fileUrl);
}
