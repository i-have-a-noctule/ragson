import type {
	AgentActivity,
	AgentCall,
	AgentCallState,
	AgentWork,
	JobProgress,
} from "./agent-activity";
import { hostIdOfClient } from "./host-connection";
import { MCP_HOSTS, type McpHost, OTHER_HOST_ID } from "./mcp-hosts";
import { callSentence, waitingSentence } from "./tool-phrases";

/** How long the pill stays after the last call of every agent ended. */
export const PILL_LINGER_MS = 120_000;
// Agents without MCP tasks poll a running job with these; a run of them on one record is one wait.
const JOB_CHECK_TOOLS: ReadonlySet<string> = new Set([
	"get_experiment",
	"get_testset",
]);
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MILLISECONDS_PER_SECOND = 1000;
const PERCENT_MAX = 100;
const COUNTED_STEP_MINIMUM = 2;
const STEP_WORD_SEPARATOR = /_/g;

export interface ActionView {
	key: string;
	sentence: string;
	state: AgentCallState;
	isOpen: boolean;
	startedAt: string;
	endedAt: string | null;
	progress: JobProgress | null;
	checks: number | null;
	error: string | null;
}

export interface AgentView {
	clientName: string;
	clientVersion: string | null;
	host: McpHost;
	label: string;
	startedAt: string;
	isWorking: boolean;
	/** Newest first. */
	actions: ActionView[];
}

const isOpenState = (state: AgentCallState) =>
	state === "running" || state === "waiting";

// A call names the records of its arguments first, so the first one is the job it checks.
const checkedRecordOf = ({ records: [checked] }: AgentCall) =>
	checked ? `${checked.kind}:${checked.record_id}` : null;

const checksSameJob = (previous: AgentCall, call: AgentCall) =>
	JOB_CHECK_TOOLS.has(call.tool) &&
	previous.tool === call.tool &&
	checkedRecordOf(call) !== null &&
	checkedRecordOf(previous) === checkedRecordOf(call);

function actionOf(calls: readonly AgentCall[]): ActionView {
	const [first] = calls;
	const last = calls[calls.length - 1];
	const isFolded = calls.length > 1;
	return {
		key: first.call_id,
		sentence: isFolded ? waitingSentence(last) : callSentence(last),
		state: last.state,
		isOpen: isOpenState(last.state),
		startedAt: first.started_at,
		endedAt: last.ended_at,
		progress: last.progress,
		checks: isFolded ? calls.length : null,
		error: last.error,
	};
}

/** One action per call, oldest first, with a run of checks on one job folded into one wait. */
export function foldedActions(calls: readonly AgentCall[]): ActionView[] {
	const runs: AgentCall[][] = [];
	for (const call of calls) {
		const currentRun = runs[runs.length - 1];
		const previous = currentRun?.[currentRun.length - 1];
		if (previous && checksSameJob(previous, call)) currentRun.push(call);
		else runs.push([call]);
	}
	return runs.map(actionOf);
}

const OTHER_HOST = MCP_HOSTS.filter((host) => host.id === OTHER_HOST_ID)[0];

const hostOf = (clientName: string): McpHost => {
	const hostId = hostIdOfClient(clientName);
	return MCP_HOSTS.find((host) => host.id === hostId) ?? OTHER_HOST;
};

function agentViewOf(work: AgentWork): AgentView {
	const host = hostOf(work.client_name);
	const actions = foldedActions(work.calls).reverse();
	return {
		clientName: work.client_name,
		clientVersion: work.client_version,
		host,
		label: host.id === OTHER_HOST_ID ? work.client_name : host.label,
		startedAt: work.calls[0]?.started_at ?? "",
		isWorking: actions.some((action) => action.isOpen),
		actions,
	};
}

const endedRecently = (action: ActionView, now: number) =>
	action.endedAt !== null && now - Date.parse(action.endedAt) <= PILL_LINGER_MS;

const isVisible = (agent: AgentView, now: number) =>
	agent.isWorking || agent.actions.some((action) => endedRecently(action, now));

/** The agents to show: those at work, and those that ended a call in the last two minutes. */
export function agentViewsOf(
	activity: AgentActivity | null,
	now: number,
): AgentView[] {
	if (activity === null) return [];
	return activity.agents
		.filter((work) => work.calls.length > 0)
		.map(agentViewOf)
		.filter((agent) => isVisible(agent, now));
}

export function pillHeadline(agents: readonly AgentView[]): string {
	const working = agents.filter((agent) => agent.isWorking);
	if (working.length === 1) return `${working[0].label} is working`;
	if (working.length > 1) return `${working.length} agents working`;
	if (agents.length === 1) return `${agents[0].label} finished`;
	return `${agents.length} agents finished`;
}

/** The action the pill names: the newest open one, else the newest one. */
export function newestAction(agents: readonly AgentView[]): ActionView | null {
	const actions = agents
		.flatMap((agent) => agent.actions)
		.sort((first, second) => second.startedAt.localeCompare(first.startedAt));
	return actions.find((action) => action.isOpen) ?? actions[0] ?? null;
}

/** The action an agent works on now, apart from its earlier ones. */
export function currentAction(agent: AgentView): ActionView | null {
	return agent.actions.find((action) => action.isOpen) ?? null;
}

/** A live duration: "42 s", "3 min", "1 h 5 min". */
export function formatWorkTime(milliseconds: number): string {
	const seconds = Math.max(
		0,
		Math.floor(milliseconds / MILLISECONDS_PER_SECOND),
	);
	if (seconds < SECONDS_PER_MINUTE) return `${seconds} s`;
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
	if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
	const hours = Math.floor(minutes / MINUTES_PER_HOUR);
	const leftMinutes = minutes % MINUTES_PER_HOUR;
	return leftMinutes === 0 ? `${hours} h` : `${hours} h ${leftMinutes} min`;
}

export interface JobProgressView {
	percent: number | null;
	caption: string;
}

/** The progress of a job as the server reports it: its step, then its counts when it has some. */
export function jobProgressOf(progress: JobProgress): JobProgressView {
	const { done, total, step } = progress;
	const hasTotal = total !== null && total > 0;
	const percent = hasTotal
		? Math.min(PERCENT_MAX, (done / total) * PERCENT_MAX)
		: null;
	const counts =
		total !== null && total >= COUNTED_STEP_MINIMUM
			? `${done} / ${total}`
			: null;
	const parts = [step?.replace(STEP_WORD_SEPARATOR, " ") ?? null, counts];
	return {
		percent,
		caption: parts.filter((part) => part !== null).join(" · ") || "Working",
	};
}
