import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type Testset = Schemas["Testset"];
export type TestsetSummary = Schemas["TestsetSummary"];
export type TestsetSource = Testset["source"];
export type TestsetCase = Schemas["TestsetCase"];
export type TestsetCaseDraft = Schemas["TestsetCaseDraft"];
export type TestsetCasePatch = Schemas["TestsetCasePatch"];
export type TestsetDraft = Schemas["TestsetDraft"];
export type TestsetPatch = Schemas["TestsetPatch"];
export type TestsetFile = Schemas["TestsetFile"];
export type TestsetGenerationSummary = Schemas["TestsetGenerationSummary"];
export type TestsetGeneration = Schemas["TestsetGeneration"];
export type TestsetGenerationRequest = Schemas["TestsetGenerationRequest"];
export type TestsetGenerationSubmission =
	Schemas["TestsetGenerationSubmission"];
export type QueryType = Schemas["QueryType"];
export type TestsetDepth = Schemas["TestsetDepth"];
export type GenerationImages = Schemas["GenerationImages"];
export type TestPlan = Schemas["TestPlan"];

export type TestsetMutationOutcome =
	{ ok: true } | { ok: false; message: string };
