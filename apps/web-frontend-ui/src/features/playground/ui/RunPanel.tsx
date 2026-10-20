import { Tabs as TabsPrimitive } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useNow } from "@/shared/hooks/useNow";
import { scrollBehavior } from "@/shared/lib/motion";
import type {
	Run,
	RunFocus,
	SortState,
	WorkspaceView,
} from "../model/playground-types";
import {
	describeRunStatus,
	isFinishedRun,
	WORKSPACE_VIEWS,
	workspaceViewOf,
} from "../model/run-descriptions";
import { nextSort } from "../model/run-metrics";
import { defaultFocus } from "../model/run-trace";
import { parseRunKey, playgroundRuns, runKeyOf } from "../model/strategy-runs";
import { Evaluation } from "./Evaluation";
import { Overview } from "./Overview";
import { Pipelines } from "./Pipelines";
import { RunHeader } from "./RunHeader";

const DEFAULT_SORT: SortState = { key: "order", direction: "asc" };
const CARD_ENTRANCE_MS = 400;

interface RunPanelProps {
	run: Run;
	actions: ReactNode;
}

function useNewlyFinished(run: Run): ReadonlySet<string> {
	const finishedKeys = playgroundRuns(run.view)
		.filter(isFinishedRun)
		.map(runKeyOf);
	const [seenKeys, setSeenKeys] = useState(
		() => new Set(run.savedAt ? finishedKeys : []),
	);
	const newlyFinishedKeys = finishedKeys.filter(
		(runKey) => !seenKeys.has(runKey),
	);
	const newlyFinishedSignature = newlyFinishedKeys.join("\n");
	useEffect(() => {
		if (!newlyFinishedSignature) return;
		const entranceTimer = window.setTimeout(
			() =>
				setSeenKeys(
					(current) =>
						new Set([...current, ...newlyFinishedSignature.split("\n")]),
				),
			CARD_ENTRANCE_MS,
		);
		return () => window.clearTimeout(entranceTimer);
	}, [newlyFinishedSignature]);
	return new Set(newlyFinishedKeys);
}

function useResultAnnouncement(run: Run, statusText: string): string {
	const finishedCount = playgroundRuns(run.view).filter(isFinishedRun).length;
	const isComplete = run.finishedAtMs !== null;
	const [announcement, setAnnouncement] = useState("");
	const latestStatusText = useRef(statusText);
	latestStatusText.current = statusText;
	useEffect(() => {
		if (finishedCount > 0 || isComplete)
			setAnnouncement(latestStatusText.current);
	}, [finishedCount, isComplete]);
	return announcement;
}

export function RunPanel({ run, actions }: RunPanelProps) {
	const [activeView, setActiveView] = useState<WorkspaceView>("overview");
	const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
	const [focus, setFocus] = useState<RunFocus | null>(null);
	const viewBody = useRef<HTMLDivElement>(null);
	const newlyFinished = useNewlyFinished(run);
	const now = useNow(run.finishedAtMs === null);
	const statusText = describeRunStatus(run, now);
	const announcement = useResultAnnouncement(run, statusText);
	const pipelineFocus = focus ?? defaultFocus(run.view);

	const showView = (view: WorkspaceView) => {
		if (view === "pipelines") setFocus(pipelineFocus);
		setActiveView(view);
	};

	const openPipeline = (runKey: string) => {
		const runFocus = parseRunKey(runKey);
		if (!runFocus) return;
		setFocus(runFocus);
		setActiveView("pipelines");
		viewBody.current?.scrollIntoView({
			block: "start",
			behavior: scrollBehavior(),
		});
	};

	return (
		<div className="run">
			<p className="sr-only" role="status">
				{announcement}
			</p>
			<RunHeader view={run.view} onInspect={openPipeline} />
			<p className="run-status">{statusText}</p>
			{run.finishedAtMs !== null && (
				<div className="run-actions">{actions}</div>
			)}
			<TabsPrimitive.Root
				value={activeView}
				onValueChange={(view) => showView(workspaceViewOf(view))}
			>
				<TabsPrimitive.List className="view-tabs" aria-label="Result views">
					{WORKSPACE_VIEWS.map((view) => (
						<TabsPrimitive.Trigger
							key={view.id}
							value={view.id}
							className="view-tab"
						>
							{view.label}
						</TabsPrimitive.Trigger>
					))}
				</TabsPrimitive.List>
				<TabsPrimitive.Content
					ref={viewBody}
					value={activeView}
					className="view-body"
					tabIndex={-1}
				>
					{activeView === "overview" && (
						<Overview
							view={run.view}
							sort={sort}
							newlyFinished={newlyFinished}
							onInspect={openPipeline}
							onSort={(key) => setSort((current) => nextSort(current, key))}
						/>
					)}
					{activeView === "pipelines" && (
						<Pipelines
							view={run.view}
							focus={pipelineFocus}
							onFocusStrategy={(strategy) =>
								setFocus({ ...pipelineFocus, strategy })
							}
							onFocusIndex={(indexId) =>
								setFocus({ ...pipelineFocus, indexId })
							}
						/>
					)}
					{activeView === "evaluation" && <Evaluation view={run.view} />}
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</div>
	);
}
