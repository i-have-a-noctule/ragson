import { z } from "zod";

// The stream data has no generated type, so this mirrors AgentActivity of
// ragson_server.application.mcp.schemas; keep the two in step.
const recordKindSchema = z.enum([
	"knowledge_base",
	"index",
	"testset",
	"testset_generation",
	"experiment",
	"evaluator",
]);

const callStateSchema = z.enum(["running", "waiting", "done", "failed"]);

const recordMentionSchema = z.object({
	kind: recordKindSchema,
	record_id: z.string(),
	name: z.string().nullable(),
});

const jobProgressSchema = z.object({
	done: z.number().int().nonnegative(),
	total: z.number().int().nonnegative().nullable(),
	step: z.string().nullable(),
});

const agentCallSchema = z.object({
	call_id: z.string(),
	tool: z.string(),
	state: callStateSchema,
	started_at: z.string(),
	ended_at: z.string().nullable(),
	records: z.array(recordMentionSchema),
	progress: jobProgressSchema.nullable(),
	error: z.string().nullable(),
	waited_on_job: z.boolean(),
	checked_running_job: z.boolean(),
});

const agentWorkSchema = z.object({
	client_name: z.string(),
	client_version: z.string().nullable(),
	calls: z.array(agentCallSchema),
});

export const agentActivitySchema = z.object({
	agents: z.array(agentWorkSchema),
	sent_at: z.string(),
});

export type RecordKind = z.infer<typeof recordKindSchema>;
export type AgentCallState = z.infer<typeof callStateSchema>;
export type RecordMention = z.infer<typeof recordMentionSchema>;
export type JobProgress = z.infer<typeof jobProgressSchema>;
export type AgentCall = z.infer<typeof agentCallSchema>;
export type AgentWork = z.infer<typeof agentWorkSchema>;
export type AgentActivity = z.infer<typeof agentActivitySchema>;

/** Reads one stream message; a message this console does not understand is dropped. */
export function parseAgentActivity(data: string): AgentActivity | null {
	try {
		const parsed = agentActivitySchema.safeParse(JSON.parse(data));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}
