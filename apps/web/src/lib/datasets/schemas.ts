export type DatasetSource = 'user' | 'seed';

export interface DatasetCase {
	case_id: string;
	question: string;
	expected_answer: string;
	category: string | null;
	expected_source_paths: string[];
}

export interface Dataset {
	dataset_id: string;
	name: string;
	description: string;
	source: DatasetSource;
	knowledge_base_ids: string[];
	cases: DatasetCase[];
	created_at: string;
	updated_at: string;
}

export interface DatasetSummary {
	dataset_id: string;
	name: string;
	description: string;
	source: DatasetSource;
	knowledge_base_ids: string[];
	case_count: number;
	created_at: string;
	updated_at: string;
}

export interface DatasetCaseDraft {
	question: string;
	expected_answer: string;
	category: string | null;
	expected_source_paths: string[];
}

export type DatasetCasePatch = Partial<DatasetCaseDraft>;

export interface DatasetDraft {
	name: string;
	description: string;
	knowledge_base_ids: string[];
	cases: DatasetCaseDraft[];
}

export interface DatasetPatch {
	name?: string;
	description?: string;
}

export interface DatasetFileCase extends DatasetCaseDraft {
	case_id: string | null;
}

export interface DatasetFile {
	dataset_id: string | null;
	name: string;
	description: string;
	knowledge_base_ids: string[];
	cases: DatasetFileCase[];
}

export type DatasetFileRead = { ok: true; datasetFile: DatasetFile } | { ok: false; message: string };

export type DatasetMutationOutcome = { ok: true } | { ok: false; message: string };
