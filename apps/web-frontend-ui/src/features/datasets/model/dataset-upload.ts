export const DATASET_FILE_ACCEPT = ".csv,.json,text/csv,application/json";

const EXTENSION = /\.[^.]+$/;
const DATASET_NAME_MAXIMUM_LENGTH = 120;

export const datasetNameFromFile = (fileName: string) =>
	fileName.replace(EXTENSION, "").trim().slice(0, DATASET_NAME_MAXIMUM_LENGTH);

export function datasetUploadFormData(
	file: File,
	knowledgeBaseId: string,
	name: string,
): FormData {
	const form = new FormData();
	form.append("file", file);
	form.append("knowledge_base_id", knowledgeBaseId);
	if (name.trim()) form.append("name", name.trim());
	return form;
}
