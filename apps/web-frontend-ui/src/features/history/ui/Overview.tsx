import {
	Activity,
	ArrowUpRight,
	LayoutGrid,
	MessageSquare,
	SlidersHorizontal,
	Target,
	Timer,
} from "lucide-react";
import type { ReactNode } from "react";
import { strategyInfo } from "@/features/strategies";
import { formatInt, formatMs, formatSeconds } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	hasLatencyBreakdown,
	LATENCY_COMPONENTS,
	LATENCY_GROUPS,
	type LatencyGroup,
	latencySegments,
	OTHER_DESCRIPTION,
} from "../model/latency-breakdown";
import { describeWarmUp } from "../model/run-descriptions";
import {
	buildScoreboardColumn,
	collectPassageUsage,
	compareByUsageThenRank,
	distinctConcepts,
	fastestLatency,
	lowestBy,
	METRICS,
	MIN_RESULTS_TO_HIGHLIGHT_LOWEST,
	percentOf,
	runsOnIndex,
	sharePercentOf,
	sortRuns,
	totalTokens,
} from "../model/run-metrics";
import type {
	RAGResult,
	RunView,
	ScoreboardColumn,
	SortDirection,
	SortState,
	StrategyName,
	StrategyRun,
} from "../model/run-types";
import {
	comparesIndexes,
	finishedResults,
	hasResult,
	resultTitle,
	runKeyOf,
	runsOfView,
	runTitle,
} from "../model/strategy-runs";
import { AnswerText } from "./AnswerText";
import { IndexChip } from "./IndexChip";

const BAR_WIDTH_DECIMAL_PLACES = 1;
const ARIA_SORT_BY_DIRECTION: Record<
	SortDirection,
	"ascending" | "descending"
> = {
	asc: "ascending",
	desc: "descending",
};
const SORT_INDICATOR_BY_DIRECTION: Record<SortDirection, string> = {
	asc: "↑",
	desc: "↓",
};
const ANSWER_SKELETON_WIDTHS = ["100%", "92%", "97%", "60%"];

export interface OverviewActions {
	onInspect: (runKey: string) => void;
	onSort: (key: SortState["key"]) => void;
}

interface OverviewProps extends OverviewActions {
	view: RunView;
	sort: SortState;
	newlyFinished: ReadonlySet<string>;
}

const barWidth = (percent: number) =>
	`${percent.toFixed(BAR_WIDTH_DECIMAL_PLACES)}%`;

function Bar({
	percent,
	className = "bar",
	title,
}: {
	percent: number;
	className?: string;
	title?: string;
}) {
	return (
		<span className={className} title={title} aria-hidden="true">
			<span style={{ width: barWidth(percent) }} />
		</span>
	);
}

function LowestLabel() {
	return <span className="sr-only"> (lowest)</span>;
}

function InspectButton({
	runKey,
	label,
	onInspect,
}: {
	runKey: string;
	label: string;
	onInspect: (runKey: string) => void;
}) {
	return (
		<Button type="button" variant="text" onClick={() => onInspect(runKey)}>
			{label}
			<ArrowUpRight className="link-arrow" size={12} aria-hidden="true" />
		</Button>
	);
}

function Highlight({
	label,
	value,
	owner,
	note,
}: {
	label: string;
	value: string;
	owner: ReactNode;
	note?: string;
}) {
	return (
		<div className="highlight">
			<p className="eyebrow">{label}</p>
			<p className="highlight-value">{value}</p>
			<p className="highlight-owner">{owner}</p>
			{note && <p className="hint">{note}</p>}
		</div>
	);
}

function Highlights({ view }: { view: RunView }) {
	const results = finishedResults(view);
	if (results.length < MIN_RESULTS_TO_HIGHLIGHT_LOWEST) return null;
	const fastest = lowestBy(results, (result) => result.latency_ms);
	const leanest = lowestBy(results, totalTokens);
	const [mostShared] = collectPassageUsage(results).sort(
		compareByUsageThenRank,
	);
	return (
		<div className="highlights">
			{fastest && (
				<Highlight
					label="Fastest"
					value={formatSeconds(fastest.latency_ms)}
					owner={resultTitle(view, fastest)}
				/>
			)}
			{leanest && (
				<Highlight
					label="Fewest tokens"
					value={formatInt(totalTokens(leanest))}
					owner={resultTitle(view, leanest)}
				/>
			)}
			{mostShared && (
				<Highlight
					label="Most agreed passage"
					value={`${mostShared.ranksByRunKey.size} of ${runsOnIndex(results, mostShared.indexId)}`}
					owner={<code>{mostShared.conceptPath}</code>}
					note={
						comparesIndexes(view)
							? `runs on ${mostShared.indexId} sent it to the model`
							: "runs sent it to the model"
					}
				/>
			)}
		</div>
	);
}

function LatencyLegend() {
	return (
		<ul className="legend latency-legend" aria-label="Step colors">
			{LATENCY_GROUPS.map((group) => (
				<li key={group.id} className="legend-item">
					<span
						className="latency-swatch"
						data-group={group.id}
						aria-hidden="true"
					/>
					{group.label}
				</li>
			))}
		</ul>
	);
}

const GLOSSARY_STEPS: {
	id: string;
	label: string;
	group: LatencyGroup;
	description: string;
}[] = [
	...LATENCY_COMPONENTS,
	{
		id: "other",
		label: "Other",
		group: "other",
		description: OTHER_DESCRIPTION,
	},
];

function StepGlossary() {
	return (
		<Collapsible className="latency-glossary">
			<CollapsibleTrigger>What each step measures</CollapsibleTrigger>
			<CollapsibleContent>
				<dl className="latency-glossary-list">
					{GLOSSARY_STEPS.map((step) => (
						<div key={step.id} className="latency-glossary-item">
							<dt>
								<span
									className="latency-swatch"
									data-group={step.group}
									aria-hidden="true"
								/>
								{step.label}
							</dt>
							<dd>{step.description}</dd>
						</div>
					))}
				</dl>
			</CollapsibleContent>
		</Collapsible>
	);
}

function LatencyBar({ result }: { result: RAGResult }) {
	return (
		<div className="latency-bar" aria-hidden="true">
			{latencySegments(result)
				.filter((segment) => segment.milliseconds > 0)
				.map((segment) => (
					<span
						key={segment.label}
						className="latency-segment"
						data-group={segment.group}
						style={{
							flexGrow: Number(
								sharePercentOf(segment.milliseconds, result).toFixed(
									BAR_WIDTH_DECIMAL_PLACES,
								),
							),
						}}
						title={`${segment.label}, ${formatMs(segment.milliseconds)}: ${segment.description}`}
					>
						<span className="latency-segment-label">{segment.label}</span>
					</span>
				))}
		</div>
	);
}

function LatencySteps({ result }: { result: RAGResult }) {
	return (
		<ul className="latency-steps" aria-label="Time per step">
			{latencySegments(result).map((segment) => (
				<li
					key={segment.label}
					className="latency-step"
					title={segment.description}
				>
					<span
						className="latency-swatch"
						data-group={segment.group}
						aria-hidden="true"
					/>
					<span className="latency-step-name">{segment.label}</span>
					<span className="latency-step-time">
						{formatMs(segment.milliseconds)}
					</span>
					<span className="latency-step-share">
						{Math.round(sharePercentOf(segment.milliseconds, result))}%
					</span>
				</li>
			))}
		</ul>
	);
}

interface LatencyRunProps {
	view: RunView;
	run: StrategyRun;
	slowestMs: number;
	fastestMs: number;
	onInspect: (runKey: string) => void;
}

function LatencyRun({
	view,
	run,
	slowestMs,
	fastestMs,
	onInspect,
}: LatencyRunProps) {
	const title = (
		<h4 className="latency-run-title">
			{strategyInfo(run.strategy).label}
			<IndexChip view={view} indexId={run.index_id} />
		</h4>
	);
	if (!hasResult(run)) {
		const isFailed = run.status === "failed";
		return (
			<li className="latency-run">
				<div className="latency-run-head">
					{title}
					{!isFailed && <StatusPill status={run.status} />}
				</div>
				{isFailed ? (
					<StatusPill status="failed" />
				) : (
					<span className="skeleton latency-skeleton" />
				)}
			</li>
		);
	}
	const { result } = run;
	const isFastest = result.latency_ms === fastestMs;
	return (
		<li className="latency-run">
			<div className="latency-run-head">
				{title}
				<span className="latency-total">
					<span className={`metric-value${isFastest ? " is-lowest" : ""}`}>
						{formatSeconds(result.latency_ms)}
						{isFastest && <LowestLabel />}
					</span>
					<Bar
						className="bar latency-relative"
						percent={percentOf(result.latency_ms, slowestMs)}
						title="Total time against the slowest architecture"
					/>
				</span>
				<InspectButton
					runKey={runKeyOf(run)}
					label="Pipeline"
					onInspect={onInspect}
				/>
			</div>
			<LatencyBar result={result} />
			{!hasLatencyBreakdown(result) && (
				<p className="hint">This backend did not split the time by step.</p>
			)}
			<LatencySteps result={result} />
		</li>
	);
}

function LatencyComparison({
	view,
	onInspect,
}: {
	view: RunView;
	onInspect: (runKey: string) => void;
}) {
	const latencies = finishedResults(view).map((result) => result.latency_ms);
	const slowestMs = Math.max(0, ...latencies);
	const fastestMs = fastestLatency(latencies);
	return (
		<section className="block" aria-labelledby="latency-title">
			<div className="block-head">
				<h3 className="block-title" id="latency-title">
					<Timer className="title-icon" aria-hidden="true" />
					Where the time goes
				</h3>
				<p className="hint">
					Each bar splits one architecture's total time into its steps. The
					small bar next to each total compares it with the slowest
					architecture. Vector search is a single call to Chroma that fetches
					and scores candidates together, so those two cannot be timed apart.
					{describeWarmUp(view)}
				</p>
			</div>
			<LatencyLegend />
			<StepGlossary />
			<ol className="latency-runs">
				{runsOfView(view).map((run) => (
					<LatencyRun
						key={runKeyOf(run)}
						view={view}
						run={run}
						slowestMs={slowestMs}
						fastestMs={fastestMs}
						onInspect={onInspect}
					/>
				))}
			</ol>
		</section>
	);
}

function AnswerCardHead({
	view,
	run,
	showsStatus,
}: {
	view: RunView;
	run: StrategyRun;
	showsStatus: boolean;
}) {
	const strategy = strategyInfo(run.strategy);
	const isIndexCard = comparesIndexes(view);
	return (
		<div className="answer-card-head">
			<div>
				<h4>{isIndexCard ? run.index_id : strategy.label}</h4>
				<p className="pipeline">
					{isIndexCard
						? (view.indexDescriptions[run.index_id] ?? "")
						: strategy.pipeline}
				</p>
			</div>
			{showsStatus && <StatusPill status={run.status} />}
		</div>
	);
}

interface AnswerCardProps {
	view: RunView;
	run: StrategyRun;
	isNew: boolean;
	onInspect: (runKey: string) => void;
}

function AnswerCard({ view, run, isNew, onInspect }: AnswerCardProps) {
	const cardClass = `answer-card${isNew ? " is-new" : ""}`;
	if (hasResult(run)) {
		const { result } = run;
		return (
			<article className={cardClass}>
				<AnswerCardHead view={view} run={run} showsStatus={false} />
				<dl className="metric-strip">
					<div>
						<dt>Latency</dt>
						<dd>{formatSeconds(result.latency_ms)}</dd>
					</div>
					<div>
						<dt>Tokens</dt>
						<dd>{formatInt(totalTokens(result))}</dd>
					</div>
					<div>
						<dt>Model calls</dt>
						<dd>{formatInt(result.token_usage.model_calls)}</dd>
					</div>
					<div>
						<dt>Passages</dt>
						<dd>{formatInt(result.chunks.length)}</dd>
					</div>
				</dl>
				<AnswerText answer={result.answer} />
				<div className="answer-card-foot">
					<InspectButton
						runKey={runKeyOf(run)}
						label="Open pipeline"
						onInspect={onInspect}
					/>
				</div>
			</article>
		);
	}
	if (run.status === "failed") {
		return (
			<article className={cardClass}>
				<AnswerCardHead view={view} run={run} showsStatus />
				<Alert>
					<strong>This run failed.</strong>
					<span>{run.error ?? "No error message was returned."}</span>
				</Alert>
			</article>
		);
	}
	return (
		<article className="answer-card" aria-busy="true">
			<AnswerCardHead view={view} run={run} showsStatus />
			<div className="skeleton-lines" aria-hidden="true">
				{ANSWER_SKELETON_WIDTHS.map((width) => (
					<span key={width} className="skeleton" style={{ width }} />
				))}
			</div>
		</article>
	);
}

function AnswerCards({
	view,
	runs,
	newlyFinished,
	onInspect,
}: {
	view: RunView;
	runs: StrategyRun[];
	newlyFinished: ReadonlySet<string>;
	onInspect: (runKey: string) => void;
}) {
	return (
		<div className="answer-grid">
			{runs.map((run) => (
				<AnswerCard
					key={runKeyOf(run)}
					view={view}
					run={run}
					isNew={newlyFinished.has(runKeyOf(run))}
					onInspect={onInspect}
				/>
			))}
		</div>
	);
}

function Answers({
	view,
	newlyFinished,
	onInspect,
}: {
	view: RunView;
	newlyFinished: ReadonlySet<string>;
	onInspect: (runKey: string) => void;
}) {
	const runs = runsOfView(view);
	const isIndexComparison = comparesIndexes(view);
	return (
		<section className="block" aria-labelledby="answers-title">
			<div className="block-head">
				<h3 className="block-title" id="answers-title">
					<MessageSquare className="title-icon" aria-hidden="true" />
					Answers
				</h3>
				<p className="hint">
					{isIndexComparison
						? "Grouped by architecture, one card per index, so you can read how chunking changed each answer."
						: "Bracketed paths are the sources each answer cites."}
				</p>
			</div>
			{isIndexComparison ? (
				view.strategies.map((strategy) => {
					const info = strategyInfo(strategy);
					return (
						<div key={strategy} className="answer-group">
							<div className="answer-group-head">
								<h4 className="answer-group-title">{info.label}</h4>
								<p className="pipeline">{info.pipeline}</p>
							</div>
							<AnswerCards
								view={view}
								runs={runs.filter((run) => run.strategy === strategy)}
								newlyFinished={newlyFinished}
								onInspect={onInspect}
							/>
						</div>
					);
				})
			) : (
				<AnswerCards
					view={view}
					runs={runs}
					newlyFinished={newlyFinished}
					onInspect={onInspect}
				/>
			)}
		</section>
	);
}

interface IndexMatrixCellProps {
	view: RunView;
	run: StrategyRun | undefined;
	fastestMs: number;
	onInspect: (runKey: string) => void;
}

function IndexMatrixCell({
	view,
	run,
	fastestMs,
	onInspect,
}: IndexMatrixCellProps) {
	if (!run || !hasResult(run)) {
		return (
			<TableCell className="index-cell">
				{run?.status === "failed" ? (
					<StatusPill status="failed" />
				) : (
					<span className="skeleton" style={{ width: 96 }} />
				)}
			</TableCell>
		);
	}
	const { result } = run;
	const isFastest = result.latency_ms === fastestMs;
	return (
		<TableCell className="index-cell">
			<button
				type="button"
				className="index-cell-btn"
				aria-label={`Open ${runTitle(view, run.strategy, run.index_id)}`}
				onClick={() => onInspect(runKeyOf(run))}
			>
				<span className={`metric-value${isFastest ? " is-lowest" : ""}`}>
					{formatSeconds(result.latency_ms)}
				</span>
				<span className="index-cell-meta">
					{formatInt(totalTokens(result))} tokens
				</span>
				<span className="index-cell-meta">
					{formatInt(result.chunks.length)} passages from{" "}
					{formatInt(distinctConcepts(result))} documents
				</span>
			</button>
		</TableCell>
	);
}

function IndexMatrixRow({
	view,
	strategy,
	onInspect,
}: {
	view: RunView;
	strategy: StrategyName;
	onInspect: (runKey: string) => void;
}) {
	const runs = runsOfView(view);
	const strategyRuns = view.indexIds.map((indexId) =>
		runs.find((run) => run.strategy === strategy && run.index_id === indexId),
	);
	const fastestMs = fastestLatency(
		strategyRuns.flatMap((run) => (run?.result ? [run.result.latency_ms] : [])),
	);
	return (
		<TableRow>
			<TableHead scope="row" className="sticky-col">
				{strategyInfo(strategy).label}
			</TableHead>
			{strategyRuns.map((run, position) => (
				<IndexMatrixCell
					key={view.indexIds[position]}
					view={view}
					run={run}
					fastestMs={fastestMs}
					onInspect={onInspect}
				/>
			))}
		</TableRow>
	);
}

function IndexMatrix({
	view,
	onInspect,
}: {
	view: RunView;
	onInspect: (runKey: string) => void;
}) {
	if (!comparesIndexes(view)) return null;
	return (
		<section className="block" aria-labelledby="index-matrix-title">
			<div className="block-head">
				<h3 className="block-title" id="index-matrix-title">
					<LayoutGrid className="title-icon" aria-hidden="true" />
					Chunking comparison
				</h3>
				<p className="hint">
					Each architecture run against each index. The marked latency is the
					fastest index for that architecture. Select a cell to open that
					pipeline.
				</p>
			</div>
			<Table className="index-matrix">
				<caption className="sr-only">
					Latency, tokens and passages for each architecture and index
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead
							scope="col"
							className="sticky-col"
							icon={SlidersHorizontal}
						>
							Architecture
						</TableHead>
						{view.indexIds.map((indexId) => (
							<TableHead key={indexId} scope="col">
								<span className="index-head">
									{indexId}
									<span className="index-head-meta">
										{view.indexDescriptions[indexId] ?? ""}
									</span>
								</span>
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{view.strategies.map((strategy) => (
						<IndexMatrixRow
							key={strategy}
							view={view}
							strategy={strategy}
							onInspect={onInspect}
						/>
					))}
				</TableBody>
			</Table>
		</section>
	);
}

interface SortHeaderProps {
	label: string;
	sortKey: SortState["key"];
	sort: SortState;
	className?: string;
	onSort: (key: SortState["key"]) => void;
}

function SortHeader({
	label,
	sortKey,
	sort,
	className,
	onSort,
}: SortHeaderProps) {
	const isActive = sort.key === sortKey;
	return (
		<TableHead
			scope="col"
			aria-sort={isActive ? ARIA_SORT_BY_DIRECTION[sort.direction] : "none"}
			className={className}
		>
			<button
				type="button"
				className="sort-btn"
				onClick={() => onSort(sortKey)}
			>
				{label}
				<span className="sort-indicator" aria-hidden="true">
					{isActive ? SORT_INDICATOR_BY_DIRECTION[sort.direction] : ""}
				</span>
			</button>
		</TableHead>
	);
}

function MetricCell({
	run,
	column,
}: {
	run: StrategyRun;
	column: ScoreboardColumn;
}) {
	if (!hasResult(run)) {
		return run.status === "failed" ? (
			<TableCell>
				<span className="muted">n/a</span>
			</TableCell>
		) : (
			<TableCell>
				<span className="skeleton" style={{ width: 72 }} />
				<span className="sr-only">Waiting</span>
			</TableCell>
		);
	}
	const { metric, maximum, lowest, highlightsLowest } = column;
	const measurement = metric.measure(run.result);
	const isLowest = highlightsLowest && measurement === lowest;
	return (
		<TableCell>
			<div className="metric">
				<span className={`metric-value${isLowest ? " is-lowest" : ""}`}>
					{metric.format(measurement)}
					{isLowest && <LowestLabel />}
				</span>
				<Bar percent={percentOf(measurement, maximum)} />
			</div>
		</TableCell>
	);
}

function Scoreboard({
	view,
	sort,
	onSort,
}: {
	view: RunView;
	sort: SortState;
	onSort: (key: SortState["key"]) => void;
}) {
	const results = finishedResults(view);
	const columns = METRICS.map((metric) =>
		buildScoreboardColumn(metric, results),
	);
	return (
		<section className="block" aria-labelledby="scoreboard-title">
			<div className="block-head">
				<h3 className="block-title" id="scoreboard-title">
					<Target className="title-icon" aria-hidden="true" />
					Scoreboard
				</h3>
				<p className="hint">
					Marked values are the lowest in their column. Select a column header
					to sort.
				</p>
			</div>
			<Table containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Latency, token usage and passages per run
				</caption>
				<TableHeader>
					<TableRow>
						<SortHeader
							label="Run"
							sortKey="order"
							sort={sort}
							className="sticky-col"
							onSort={onSort}
						/>
						<TableHead scope="col" icon={Activity}>
							Status
						</TableHead>
						{columns.map(({ metric }) => (
							<SortHeader
								key={metric.key}
								label={metric.label}
								sortKey={metric.key}
								sort={sort}
								onSort={onSort}
							/>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{sortRuns(runsOfView(view), sort).map((run) => (
						<TableRow key={runKeyOf(run)}>
							<TableHead scope="row" className="sticky-col">
								<span className="strategy-cell">
									{strategyInfo(run.strategy).label}
									<IndexChip view={view} indexId={run.index_id} />
									{run.error && <span className="row-error">{run.error}</span>}
								</span>
							</TableHead>
							<TableCell>
								<StatusPill status={run.status} />
							</TableCell>
							{columns.map((column) => (
								<MetricCell key={column.metric.key} run={run} column={column} />
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
		</section>
	);
}

export function Overview({
	view,
	sort,
	newlyFinished,
	onInspect,
	onSort,
}: OverviewProps) {
	return (
		<>
			<Highlights view={view} />
			<LatencyComparison view={view} onInspect={onInspect} />
			<Answers
				view={view}
				newlyFinished={newlyFinished}
				onInspect={onInspect}
			/>
			<IndexMatrix view={view} onInspect={onInspect} />
			<Scoreboard view={view} sort={sort} onSort={onSort} />
		</>
	);
}
