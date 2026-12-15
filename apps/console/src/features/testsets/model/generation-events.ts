import { z } from "zod";
import { formatInt } from "@/shared/lib/format";
import { QUERY_TYPES } from "./query-types";
import type { QueryType } from "./testset-types";

/** The most events the activity list keeps, as the server log does. */
export const MAX_GENERATION_EVENTS = 200;

const PLANNER_TOOL_TEXTS: Record<string, string> = {
	list_concepts: "Planner listed the concepts",
	read_concept: "Planner read",
	linked_concepts: "Planner followed the links of",
};

const isQueryType = (value: unknown): value is QueryType =>
	typeof value === "string" && value in QUERY_TYPES;

const optionalCount = z.number().int().nonnegative().nullish();

// The stream data has no generated type, so this mirrors GenerationEvent of
// ragson_server.agents.testset_generation.schemas; its kinds are a wire contract.
export const generationEventSchema = z.object({
	kind: z.enum([
		"planner_tool_call",
		"plan_ready",
		"batch_written",
		"rate_limit_wait",
		"resumed",
		"saved",
	]),
	at: z.string(),
	tool_name: z.string().nullish(),
	concept_path: z.string().nullish(),
	query_type: z.custom<QueryType>(isQueryType).nullish(),
	case_count: optionalCount,
	query_type_count: optionalCount,
	kept: optionalCount,
	dropped: optionalCount,
	wait_seconds: z.number().nonnegative().nullish(),
	attempt: optionalCount,
	attempt_count: optionalCount,
});

export type GenerationEvent = z.infer<typeof generationEventSchema>;

/** An event with its number in the stream, which names it in the list. */
export interface NumberedGenerationEvent {
	number: string;
	event: GenerationEvent;
}

/** Reads one stream message; a message this console does not know is left out. */
export function parseGenerationEvent(data: string): GenerationEvent | null {
	try {
		const parsed = generationEventSchema.safeParse(JSON.parse(data));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

const eventTimeFormat = new Intl.DateTimeFormat(undefined, {
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
});

/** The clock time of an event, as the activity list shows it. */
export const eventTime = (event: GenerationEvent) =>
	eventTimeFormat.format(new Date(event.at));

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

function plannerToolLine(event: GenerationEvent): string {
	const text =
		PLANNER_TOOL_TEXTS[event.tool_name ?? ""] ??
		`Planner called ${event.tool_name ?? "a tool"}`;
	return event.concept_path ? `${text} ${event.concept_path}` : text;
}

/** One sentence per event, for a row of the activity list. */
export function eventLine(event: GenerationEvent): string {
	switch (event.kind) {
		case "planner_tool_call":
			return plannerToolLine(event);
		case "plan_ready":
			return `Plan ready: ${counted(event.case_count ?? 0, "case", "cases")} in ${counted(event.query_type_count ?? 0, "query type", "query types")}`;
		case "batch_written": {
			const queryType = event.query_type
				? QUERY_TYPES[event.query_type].label
				: "cases";
			return `Batch of ${queryType}: ${formatInt(event.kept ?? 0)} kept, ${formatInt(event.dropped ?? 0)} dropped`;
		}
		case "rate_limit_wait":
			return `Rate limit: waiting ${formatInt(event.wait_seconds ?? 0)} s (${formatInt(event.attempt ?? 0)} of ${formatInt(event.attempt_count ?? 0)})`;
		case "resumed":
			return "Resumed after a server restart, from the last saved batch";
		case "saved":
			return `Saved the test set with ${counted(event.case_count ?? 0, "case", "cases")}`;
	}
}
