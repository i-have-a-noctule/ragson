import type { McpSummary } from "@/features/mcp";
import type { components } from "@/shared/api/schema.gen";
import { CONNECTION_STATE_LABELS } from "@/shared/lib/connection-status";

export type SignalLevel = "ok" | "busy" | "alert" | "idle";

/**
 * A section's live state in the rail. `count` is the number shown beside the section name;
 * `attention` says whether `line` replaces the section's description. Empty sections keep the
 * description, because it says what will appear there.
 */
export interface SectionSignal {
	line: string;
	level: SignalLevel;
	count: string;
	attention: boolean;
}

type RunState = components["schemas"]["ExperimentSummary"]["status"];
type ExperimentSummary = components["schemas"]["ExperimentSummary"];
type TestsetGeneration = components["schemas"]["TestsetGeneration"];
type ConnectionState = components["schemas"]["ConnectionState"];

/** A job the rail lists under Running now, with what it links to. */
export interface RunningJob {
	kind: "experiment" | "generation";
	id: string;
	name: string;
}

const RUNNING_STATUSES: ReadonlySet<string> = new Set(["pending", "running"]);

/** Running experiments first, then the test sets being written, each by its name. */
export function runningJobsOf(
	experiments: readonly ExperimentSummary[],
	generations: readonly TestsetGeneration[],
): RunningJob[] {
	return [
		...experiments
			.filter((experiment) => experiment.status === "running")
			.map((experiment) => ({
				kind: "experiment" as const,
				id: experiment.experiment_id,
				name: experiment.name,
			})),
		...generations
			.filter((generation) => RUNNING_STATUSES.has(generation.status))
			.map((generation) => ({
				kind: "generation" as const,
				id: generation.generation_id,
				name: `Test set · ${generation.knowledge_base_name}`,
			})),
	];
}

const counted = (count: number, singular: string, plural = `${singular}s`) =>
	`${count} ${count === 1 ? singular : plural}`;

const countOf = <T>(items: readonly T[], matches: (item: T) => boolean) =>
	items.filter(matches).length;

export function experimentsSignal(
	statuses: readonly RunState[],
): SectionSignal {
	const count = String(statuses.length);
	const failed = countOf(statuses, (status) => status === "failed");
	if (failed > 0)
		return {
			line: `${failed} failed`,
			level: "alert",
			count,
			attention: true,
		};
	const running = countOf(statuses, (status) => status === "running");
	const queued = countOf(statuses, (status) => status === "pending");
	if (running > 0)
		return {
			line: `${running} running`,
			level: "busy",
			count,
			attention: true,
		};
	if (queued > 0)
		return { line: `${queued} queued`, level: "busy", count, attention: true };
	if (statuses.length === 0)
		return { line: "None yet", level: "idle", count, attention: false };
	return {
		line: counted(statuses.length, "experiment"),
		level: "ok",
		count,
		attention: false,
	};
}

type KnowledgeBaseOrigin = components["schemas"]["KnowledgeBaseInfo"]["origin"];

/** A benchmark waits for the user to build its index, so it is never "not indexed" work. */
export function knowledgeBasesSignal(
	knowledgeBases: readonly {
		ingested: boolean;
		last_ingestion_error: string | null;
		origin: KnowledgeBaseOrigin;
	}[],
): SectionSignal {
	const count = String(knowledgeBases.length);
	const failed = countOf(knowledgeBases, (base) =>
		Boolean(base.last_ingestion_error),
	);
	if (failed > 0)
		return {
			line: `${failed} failed to index`,
			level: "alert",
			count,
			attention: true,
		};
	const pending = countOf(
		knowledgeBases,
		(base) => !base.ingested && base.origin !== "benchmark",
	);
	if (pending > 0)
		return {
			line: `${pending} not indexed`,
			level: "idle",
			count,
			attention: true,
		};
	if (knowledgeBases.length === 0)
		return { line: "None yet", level: "idle", count, attention: false };
	return {
		line: `${countOf(knowledgeBases, (base) => base.ingested)} ready`,
		level: "ok",
		count,
		attention: false,
	};
}

export function testsetsSignal(
	testsets: readonly { case_count: number }[],
): SectionSignal {
	const cases = testsets.reduce((total, set) => total + set.case_count, 0);
	const count = String(testsets.length);
	if (testsets.length === 0)
		return { line: "None yet", level: "idle", count, attention: false };
	return { line: counted(cases, "case"), level: "ok", count, attention: false };
}

export function architecturesSignal(architectureCount: number): SectionSignal {
	return {
		line: counted(architectureCount, "architecture"),
		level: "ok",
		count: String(architectureCount),
		attention: false,
	};
}

export function evalsSignal(
	evaluators: readonly { source: "built_in" | "saved" }[],
	measuredMetricCount: number,
): SectionSignal {
	const written = countOf(
		evaluators,
		(evaluator) => evaluator.source === "saved",
	);
	return {
		line: `${written} written by you`,
		level: written > 0 ? "ok" : "idle",
		count: String(measuredMetricCount + evaluators.length),
		attention: false,
	};
}

const stateWord = (state: ConnectionState) =>
	CONNECTION_STATE_LABELS[state].toLowerCase();

export function connectionsSignal(
	states: readonly ConnectionState[],
): SectionSignal {
	if (states.length === 0)
		return {
			line: "Not connected",
			level: "idle",
			count: "0",
			attention: false,
		};
	const working = countOf(states, (state) => state === "ok");
	const count = `${working}/${states.length}`;
	const failing = countOf(states, (state) => state === "failing");
	if (failing > 0)
		return {
			line: `${failing} ${stateWord("failing")}`,
			level: "alert",
			count,
			attention: true,
		};
	const degraded = countOf(states, (state) => state === "degraded");
	if (degraded > 0)
		return {
			line: `${degraded} ${stateWord("degraded")}`,
			level: "alert",
			count,
			attention: true,
		};
	return {
		line: `${working} of ${states.length} ${stateWord("ok")}`,
		level: "ok",
		count,
		attention: false,
	};
}

/** Health LED for a set of connections: the top bar shows `working/total`. */
export function connectionsHealth(states: readonly ConnectionState[]) {
	return {
		healthy: countOf(states, (state) => state === "ok"),
		total: states.length,
		level: connectionsSignal(states).level,
	};
}

export interface McpHealth {
	label: string;
	detail: string;
	level: SignalLevel;
}

export function mcpSignal(summary: McpSummary): SectionSignal {
	const count = String(summary.knownHosts);
	if (summary.serverState === "unreachable")
		return {
			line: "Server unreachable",
			level: "alert",
			count: "",
			attention: true,
		};
	if (summary.activeHosts > 0)
		return {
			line: `${summary.activeHosts} active`,
			level: "ok",
			count,
			attention: true,
		};
	if (summary.knownHosts > 0)
		return {
			line: `${summary.knownHosts} seen, none active`,
			level: "idle",
			count,
			attention: false,
		};
	return { line: "No agent connected", level: "idle", count, attention: false };
}

export function mcpHealth(
	summary: McpSummary,
	activeWindowMinutes: number,
): McpHealth {
	if (summary.serverState === "unreachable")
		return {
			label: "MCP",
			detail: "MCP server unreachable",
			level: "alert",
		};
	if (summary.activeHosts > 0)
		return {
			label: `MCP ${summary.activeHosts}`,
			detail: `MCP server running, ${counted(summary.activeHosts, "agent")} active`,
			level: "ok",
		};
	return {
		label: "MCP",
		detail: `MCP server running, no agent in the last ${activeWindowMinutes} min`,
		level: "idle",
	};
}
