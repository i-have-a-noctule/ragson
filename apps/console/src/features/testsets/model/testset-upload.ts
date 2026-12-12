export const TESTSET_FILE_ACCEPT = ".csv,.json,text/csv,application/json";

const EXTENSION = /\.[^.]+$/;
const TESTSET_NAME_MAXIMUM_LENGTH = 120;

export const testsetNameFromFile = (fileName: string) =>
	fileName.replace(EXTENSION, "").trim().slice(0, TESTSET_NAME_MAXIMUM_LENGTH);

export function testsetUploadFormData(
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
