import type {
	AgentActivity,
	AgentCall,
	AgentCallState,
	AgentWork,
	JobProgress,
	RecordKind,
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
// An agent checks a running job every few seconds; a minute with no check ends the wait.
const CHECKS_STAY_OPEN_MS = 60_000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MILLISECONDS_PER_SECOND = 1000;
const PERCENT_MAX = 100;
const MINIMUM_TOTAL_WITH_COUNTS = 2;
const STEP_WORD_SEPARATOR = /_/g;
const JOB_RECORD_KINDS: ReadonlySet<RecordKind> = new Set([
	"experiment",
	"testset_generation",
]);
const OTHER_HOST = MCP_HOSTS.filter((host) => host.id === OTHER_HOST_ID)[0];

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

const checkedJobOf = ({ records }: AgentCall) => {
	const job = records.find((record) => JOB_RECORD_KINDS.has(record.kind));
	return job ? `${job.kind}:${job.record_id}` : null;
};

/** A check of a job still at work, or the next check of it, still in flight. */
const checksSameJob = (previous: AgentCall, call: AgentCall) =>
	JOB_CHECK_TOOLS.has(call.tool) &&
	previous.tool === call.tool &&
	previous.checked_running_job &&
	(call.checked_running_job || isOpenState(call.state)) &&
	checkedJobOf(call) !== null &&
	checkedJobOf(previous) === checkedJobOf(call);

const endedAgo = (call: AgentCall, now: number) =>
	call.ended_at === null ? 0 : now - Date.parse(call.ended_at);

function singleActionOf(call: AgentCall): ActionView {
	return {
		key: call.call_id,
		sentence: callSentence(call),
		state: call.state,
		isOpen: isOpenState(call.state),
		startedAt: call.started_at,
		endedAt: call.ended_at,
		progress: call.progress,
		checks: null,
		error: call.error,
	};
}

/** A run of checks of one job: a wait while the checks keep coming, then the last read. */
function waitActionOf(checks: readonly AgentCall[], now: number): ActionView {
	const [first] = checks;
	const last = checks[checks.length - 1];
	const isWaiting = endedAgo(last, now) <= CHECKS_STAY_OPEN_MS;
	return {
		...singleActionOf(last),
		key: first.call_id,
		sentence: isWaiting ? waitingSentence(last) : callSentence(last),
		state: isWaiting ? "waiting" : last.state,
		isOpen: isWaiting,
		startedAt: first.started_at,
		checks: checks.length,
	};
}

/** One action per call, oldest first, with a run of checks of one job folded into one wait. */
export function foldedActions(
	calls: readonly AgentCall[],
	now: number,
): ActionView[] {
	const runs: AgentCall[][] = [];
	for (const call of calls) {
		const currentRun = runs[runs.length - 1];
		const previous = currentRun?.[currentRun.length - 1];
		if (previous && checksSameJob(previous, call)) currentRun.push(call);
		else runs.push([call]);
	}
	return runs.map((run) =>
		run.length > 1 ? waitActionOf(run, now) : singleActionOf(run[0]),
	);
}

const hostOf = (clientName: string): McpHost => {
	const hostId = hostIdOfClient(clientName);
	return MCP_HOSTS.find((host) => host.id === hostId) ?? OTHER_HOST;
};

function agentViewOf(work: AgentWork, now: number): AgentView {
	const host = hostOf(work.client_name);
	const actions = foldedActions(work.calls, now).reverse();
	return {
		clientName: work.client_name,
		clientVersion: work.client_version,
		host,
		label: host.id === OTHER_HOST_ID ? work.client_name : host.label,
		startedAt: work.calls[0].started_at,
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
		.map((work) => agentViewOf(work, now))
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
	const remainingMinutes = minutes % MINUTES_PER_HOUR;
	return remainingMinutes === 0
		? `${hours} h`
		: `${hours} h ${remainingMinutes} min`;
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
		total !== null && total >= MINIMUM_TOTAL_WITH_COUNTS
			? `${done} / ${total}`
			: null;
	const parts = [step?.replace(STEP_WORD_SEPARATOR, " ") ?? null, counts];
	return {
		percent,
		caption: parts.filter((part) => part !== null).join(" · ") || "Working",
	};
}
