import type { DatasetCase, DatasetFile, DatasetFileRead } from './schemas';

const SOURCE_PATH_SEPARATOR = /[\n,]/;
const EXPORT_INDENT_SPACES = 2;
const UNREADABLE_FILE_MESSAGE = 'This file is not a dataset JSON file. Export a dataset to see the expected format.';

export const categoriesOf = (cases: DatasetCase[]) =>
	[
		...new Set(
			cases.map((datasetCase) => datasetCase.category).filter((category): category is string => category !== null),
		),
	].sort();

export const casesInCategory = (cases: DatasetCase[], category: string | null) =>
	category === null ? cases : cases.filter((datasetCase) => datasetCase.category === category);

export const parseSourcePaths = (typedPaths: string) =>
	typedPaths
		.split(SOURCE_PATH_SEPARATOR)
		.map((path) => path.trim())
		.filter(Boolean);

export const formatSourcePaths = (paths: string[]) => paths.join('\n');

export const withKnowledgeBaseAssignment = (knowledgeBaseIds: string[], knowledgeBaseId: string, isAssigned: boolean) =>
	isAssigned
		? [...knowledgeBaseIds, knowledgeBaseId]
		: knowledgeBaseIds.filter((assignedId) => assignedId !== knowledgeBaseId);

const isDatasetFileShape = (candidate: unknown): candidate is DatasetFile =>
	typeof candidate === 'object' &&
	candidate !== null &&
	'name' in candidate &&
	typeof candidate.name === 'string' &&
	'cases' in candidate &&
	Array.isArray(candidate.cases);

export async function readDatasetFile(file: File): Promise<DatasetFileRead> {
	try {
		const parsedFile: unknown = JSON.parse(await file.text());
		if (!isDatasetFileShape(parsedFile)) return { ok: false, message: UNREADABLE_FILE_MESSAGE };
		return { ok: true, datasetFile: parsedFile };
	} catch {
		return { ok: false, message: UNREADABLE_FILE_MESSAGE };
	}
}

export function downloadDatasetFile(datasetFile: DatasetFile, fileName: string) {
	const fileUrl = URL.createObjectURL(
		new Blob([JSON.stringify(datasetFile, null, EXPORT_INDENT_SPACES)], { type: 'application/json' }),
	);
	const downloadLink = document.createElement('a');
	downloadLink.href = fileUrl;
	downloadLink.download = fileName;
	downloadLink.click();
	URL.revokeObjectURL(fileUrl);
}
