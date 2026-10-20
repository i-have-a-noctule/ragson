import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type Dataset = Schemas["Dataset"];
export type DatasetSummary = Schemas["DatasetSummary"];
export type DatasetSource = Dataset["source"];
export type DatasetCase = Schemas["DatasetCase"];
export type DatasetCaseDraft = Schemas["DatasetCaseDraft"];
export type DatasetDraft = Schemas["DatasetDraft"];
export type DatasetPatch = Schemas["DatasetPatch"];
export type DatasetFile = Schemas["DatasetFile"];

export type DatasetFileRead =
	| { ok: true; datasetFile: DatasetFile }
	| { ok: false; message: string };

export type DatasetMutationOutcome =
	| { ok: true }
	| { ok: false; message: string };
