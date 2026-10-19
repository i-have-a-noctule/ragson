import { Tabs as TabsPrimitive } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { MILLISECONDS_PER_SECOND, formatDateTime } from '@/lib/format';
import { scrollBehavior } from '@/lib/motion';
import { nextSort } from '@/lib/run/metrics';
import { experimentRuns, parseRunKey, runKeyOf } from '@/lib/run/runs';
import type { Run, RunFocus, SortState, WorkspaceView } from '@/lib/run/schemas';
import { defaultFocus } from '@/lib/run/trace';
import type { ExperimentRun } from '@/lib/schemas';
import { Evaluation } from './Evaluation';
import { Overview } from './Overview';
import { Pipelines } from './Pipelines';
import { RunHeader } from './RunHeader';

const DEFAULT_SORT: SortState = { key: 'order', direction: 'asc' };
const CARD_ENTRANCE_MS = 400;
const VIEWS: { id: WorkspaceView; label: string }[] = [
	{ id: 'overview', label: 'Overview' },
	{ id: 'pipelines', label: 'Pipelines' },
	{ id: 'evaluation', label: 'Evaluation' },
];

interface RunPanelProps {
	run: Run;
	onNewQuestion: () => void;
	onShowHistory: () => void;
}

const isFinished = (experimentRun: ExperimentRun) => experimentRun.status === 'done' || experimentRun.status === 'failed';

function describeRunStatus(run: Run): string {
	const runs = experimentRuns(run.view);
	const finishedCount = runs.filter((experimentRun) => experimentRun.status === 'done').length;
	const failedCount = runs.filter((experimentRun) => experimentRun.status === 'failed').length;
	const failedNote = failedCount ? ` · ${failedCount} failed` : '';
	if (run.savedAt) return `Saved run from ${formatDateTime(run.savedAt)} · ${runs.length} runs${failedNote}`;
	const elapsedMs = (run.finishedAt ?? performance.now()) - run.startedAt;
	const elapsedSeconds = Math.round(elapsedMs / MILLISECONDS_PER_SECOND);
	return run.finishedAt === null
		? `${finishedCount + failedCount} of ${runs.length} done · ${elapsedSeconds} s elapsed${failedNote}`
		: `Finished ${finishedCount} of ${runs.length} in ${elapsedSeconds} s${failedNote}`;
}

function useNewlyFinished(run: Run): ReadonlySet<string> {
	const finishedKeys = experimentRuns(run.view).filter(isFinished).map(runKeyOf);
	const [seenKeys, setSeenKeys] = useState(() => new Set(run.savedAt ? finishedKeys : []));
	const newlyFinishedKeys = finishedKeys.filter((runKey) => !seenKeys.has(runKey));
	const newlyFinishedSignature = newlyFinishedKeys.join('\n');
	useEffect(() => {
		if (!newlyFinishedSignature) return;
		const entranceTimer = window.setTimeout(
			() => setSeenKeys((current) => new Set([...current, ...newlyFinishedSignature.split('\n')])),
			CARD_ENTRANCE_MS,
		);
		return () => window.clearTimeout(entranceTimer);
	}, [newlyFinishedSignature]);
	return new Set(newlyFinishedKeys);
}

function useResultAnnouncement(run: Run, statusText: string): string {
	const finishedCount = experimentRuns(run.view).filter(isFinished).length;
	const isComplete = run.finishedAt !== null;
	const [announcement, setAnnouncement] = useState('');
	const latestStatusText = useRef(statusText);
	latestStatusText.current = statusText;
	useEffect(() => {
		if (finishedCount > 0 || isComplete) setAnnouncement(latestStatusText.current);
	}, [finishedCount, isComplete]);
	return announcement;
}

export function RunPanel({ run, onNewQuestion, onShowHistory }: RunPanelProps) {
	const [activeView, setActiveView] = useState<WorkspaceView>('overview');
	const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
	const [focus, setFocus] = useState<RunFocus | null>(null);
	const viewBody = useRef<HTMLDivElement>(null);
	const newlyFinished = useNewlyFinished(run);
	const statusText = describeRunStatus(run);
	const announcement = useResultAnnouncement(run, statusText);
	const pipelineFocus = focus ?? defaultFocus(run.view);

	const showView = (view: WorkspaceView) => {
		if (view === 'pipelines') setFocus(pipelineFocus);
		setActiveView(view);
	};

	const openPipeline = (runKey: string) => {
		setFocus(parseRunKey(runKey));
		setActiveView('pipelines');
		viewBody.current?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
	};

	return (
		<div className="run">
			<p className="sr-only" role="status">
				{announcement}
			</p>
			<RunHeader view={run.view} onInspect={openPipeline} />
			<p className="run-status">{statusText}</p>
			{run.finishedAt !== null && (
				<div className="run-actions">
					<button type="button" className="btn btn-link" onClick={onNewQuestion}>
						Ask another question
					</button>
					<button type="button" className="btn btn-quiet" onClick={onShowHistory}>
						See execution history
					</button>
				</div>
			)}
			<TabsPrimitive.Root value={activeView} onValueChange={(view) => showView(view as WorkspaceView)}>
				<TabsPrimitive.List className="view-tabs" aria-label="Result views">
					{VIEWS.map((view) => (
						<TabsPrimitive.Trigger key={view.id} value={view.id} className="view-tab">
							{view.label}
						</TabsPrimitive.Trigger>
					))}
				</TabsPrimitive.List>
				<TabsPrimitive.Content ref={viewBody} value={activeView} className="view-body" tabIndex={-1}>
					{activeView === 'overview' && (
						<Overview
							view={run.view}
							sort={sort}
							newlyFinished={newlyFinished}
							onInspect={openPipeline}
							onSort={(key) => setSort((current) => nextSort(current, key))}
						/>
					)}
					{activeView === 'pipelines' && (
						<Pipelines
							view={run.view}
							focus={pipelineFocus}
							onFocusStrategy={(strategy) => setFocus({ ...pipelineFocus, strategy })}
							onFocusIndex={(indexId) => setFocus({ ...pipelineFocus, indexId })}
						/>
					)}
					{activeView === 'evaluation' && <Evaluation view={run.view} />}
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</div>
	);
}
