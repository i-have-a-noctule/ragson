import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type Dataset = Schemas["Dataset"];
export type DatasetSummary = Schemas["DatasetSummary"];
export type DatasetSource = Dataset["source"];
export type DatasetCase = Schemas["DatasetCase"];
export type DatasetCaseDraft = Schemas["DatasetCaseDraft"];
export type DatasetCasePatch = Schemas["DatasetCasePatch"];
export type DatasetDraft = Schemas["DatasetDraft"];
export type DatasetPatch = Schemas["DatasetPatch"];
export type DatasetFile = Schemas["DatasetFile"];
export type DatasetGenerationSummary = Schemas["DatasetGenerationSummary"];
export type DatasetGeneration = Schemas["DatasetGeneration"];
export type DatasetGenerationRequest = Schemas["DatasetGenerationRequest"];
export type DatasetGenerationSubmission =
	Schemas["DatasetGenerationSubmission"];
export type QueryType = Schemas["QueryType"];
export type TestPlan = Schemas["TestPlan"];

export type DatasetMutationOutcome =
	| { ok: true }
	| { ok: false; message: string };
