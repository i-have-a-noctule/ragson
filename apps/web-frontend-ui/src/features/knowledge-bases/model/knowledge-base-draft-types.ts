import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type KnowledgeBaseDraft = Schemas["KnowledgeBaseDraft"];
export type DraftStatus = Schemas["DraftStatus"];
export type DraftFileOutcome = Schemas["DraftFileOutcome"];
export type DraftTreeEntry = Schemas["DraftTreeEntry"];
export type ValidationFinding = Schemas["ValidationFinding"];
