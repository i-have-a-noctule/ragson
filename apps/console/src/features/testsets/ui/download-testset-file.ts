import type { TestsetFile } from "../model/testset-types";

const EXPORT_INDENT_SPACES = 2;

export function downloadTestsetFile(
	testsetFile: TestsetFile,
	fileName: string,
) {
	const fileUrl = URL.createObjectURL(
		new Blob([JSON.stringify(testsetFile, null, EXPORT_INDENT_SPACES)], {
			type: "application/json",
		}),
	);
	const downloadLink = document.createElement("a");
	downloadLink.href = fileUrl;
	downloadLink.download = fileName;
	downloadLink.click();
	URL.revokeObjectURL(fileUrl);
}
