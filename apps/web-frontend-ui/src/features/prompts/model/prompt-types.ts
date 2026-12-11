import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type PromptEntry = Schemas["PromptEntry"];
export type PromptDetail = Schemas["PromptDetail"];
export type PromptList = Schemas["PromptList"];
export type PromptWrite = Schemas["PromptWrite"];
export type RenderedPrompt = Schemas["RenderedPrompt"];
export type AnswerApproachChoice = Schemas["AnswerApproachChoice"];
export type AnswerApproach = Schemas["AnswerApproach"];
