import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type ExecutionSummary = Schemas["ExecutionSummary"];
export type ExecutionRecord = Schemas["ExecutionRecord"];
export type ExecutionKind = ExecutionSummary["kind"];
export type EvaluationJob = Schemas["EvaluationJob"];
