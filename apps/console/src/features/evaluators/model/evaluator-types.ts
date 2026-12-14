import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type EvaluatorEntry = Schemas["EvaluatorEntry"];
export type EvaluatorList = Schemas["EvaluatorList"];
export type EvaluatorVariable = Schemas["EvaluatorVariable"];
export type EvaluatorWrite = Schemas["EvaluatorWrite"];
export type EvaluatorChoice = Schemas["EvaluatorChoice"];
export type StoredEvaluator = Schemas["StoredEvaluator"];
export type JudgePromptEntry = Schemas["JudgePromptEntry"];
export type JudgePromptWrite = Schemas["JudgePromptWrite"];
export type JudgeCriterion = JudgePromptEntry["criterion"];
export type EvaluatorTrialRequest = Schemas["EvaluatorTrialRequest"];
export type EvaluatorTrial = Schemas["EvaluatorTrial"];
export type EvaluatorTrialResult = Schemas["EvaluatorTrialResult"];
export type EvaluatorTrialAnswer = Schemas["EvaluatorTrialAnswer"];
export type TrialExperimentSummary = Schemas["ExperimentSummary"];
export type TrialExperiment = Schemas["Experiment"];
