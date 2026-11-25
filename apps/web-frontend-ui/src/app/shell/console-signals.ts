import type { components } from "@/shared/api/schema.gen";

export type SignalLevel = "ok" | "busy" | "alert" | "idle";

export interface SectionSignal {
	line: string;
	level: SignalLevel;
}

type RunState = components["schemas"]["ExperimentSummary"]["status"];
type ConnectionState = components["schemas"]["ConnectionState"];

const counted = (count: number, singular: string, plural = `${singular}s`) =>
	`${count} ${count === 1 ? singular : plural}`;

const countOf = <T>(items: readonly T[], matches: (item: T) => boolean) =>
	items.filter(matches).length;

export function experimentsSignal(
	statuses: readonly RunState[],
): SectionSignal {
	const running = countOf(statuses, (status) => status === "running");
	const queued = countOf(statuses, (status) => status === "pending");
	if (running > 0) return { line: `${running} running`, level: "busy" };
	if (queued > 0) return { line: `${queued} queued`, level: "busy" };
	if (statuses.length === 0) return { line: "None yet", level: "idle" };
	return { line: counted(statuses.length, "experiment"), level: "ok" };
}

export function runsSignal(statuses: readonly RunState[]): SectionSignal {
	const failed = countOf(statuses, (status) => status === "failed");
	if (failed > 0) return { line: `${failed} failed`, level: "alert" };
	const completed = countOf(statuses, (status) => status === "completed");
	if (completed === 0) return { line: "No runs yet", level: "idle" };
	return { line: `${completed} completed`, level: "ok" };
}

export function knowledgeBasesSignal(
	knowledgeBases: readonly {
		ingested: boolean;
		last_ingestion_error: string | null;
	}[],
): SectionSignal {
	const failed = countOf(knowledgeBases, (base) =>
		Boolean(base.last_ingestion_error),
	);
	if (failed > 0) return { line: `${failed} failed to index`, level: "alert" };
	const pending = countOf(knowledgeBases, (base) => !base.ingested);
	if (pending > 0) return { line: `${pending} not indexed`, level: "idle" };
	if (knowledgeBases.length === 0) return { line: "None yet", level: "idle" };
	return { line: `${knowledgeBases.length} ready`, level: "ok" };
}

export function datasetsSignal(
	datasets: readonly { case_count: number }[],
): SectionSignal {
	if (datasets.length === 0) return { line: "None yet", level: "idle" };
	const cases = datasets.reduce((total, set) => total + set.case_count, 0);
	return { line: counted(cases, "case"), level: "ok" };
}

const isFailingState = (state: ConnectionState) =>
	state === "failing" || state === "degraded";

export function connectionsSignal(
	states: readonly ConnectionState[],
): SectionSignal {
	if (states.length === 0) return { line: "Not connected", level: "idle" };
	const failing = countOf(states, isFailingState);
	if (failing > 0) return { line: `${failing} failing`, level: "alert" };
	const healthy = countOf(states, (state) => state === "ok");
	return { line: `${healthy} of ${states.length} healthy`, level: "ok" };
}

/** Health LED for a set of connections: the top bar shows `healthy/total`. */
export function connectionsHealth(states: readonly ConnectionState[]) {
	return {
		healthy: countOf(states, (state) => state === "ok"),
		total: states.length,
		level: connectionsSignal(states).level,
	};
}
