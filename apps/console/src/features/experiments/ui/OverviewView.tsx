import type { UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ArrowRightIcon,
	CheckIcon,
	ClockIcon,
	CoinsIcon,
	type IconComponent,
	PlayIcon,
	ScaleIcon,
	TrophyIcon,
	ZapIcon,
} from "@/shared/ui/icons";
import { Meter } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import type {
	ContenderOutcome,
	ExperimentReport,
	Verdict,
} from "../model/experiment-types";
import {
	type OverviewColumn,
	overviewColumnsOf,
	reasonOf,
	recommendationOf,
	type Standout,
	type StandoutId,
	standoutsOf,
} from "../model/overview-summary";
import { outcomeNotes } from "../model/verdict";
import { EstimatedCostNote } from "./EstimatedCostNote";
import { ReportGate } from "./ReportGate";
import { VerdictLoopLabel } from "./VerdictLoopLabel";

export const OVERVIEW_TITLE_ID = "overview-title";
const WINNER_TOPIC = "winner";
export const WINNER_EXPLAINER_LABEL = "How we pick a winner";

const STANDOUT_ICONS: Record<StandoutId, IconComponent> = {
	pick: ScaleIcon,
	most_right: TrophyIcon,
	fast_cheap: ZapIcon,
	fast: ZapIcon,
	cheap: CoinsIcon,
};

const COLUMN_ICONS: Record<OverviewColumn["id"], IconComponent> = {
	right: CheckIcon,
	wait: ClockIcon,
	price: CoinsIcon,
};

type NameOf = (contenderId: string) => string;

function Standouts({
	standouts,
	nameOf,
}: {
	standouts: readonly Standout[];
	nameOf: NameOf;
}) {
	return (
		<ul className="overview-standouts">
			{standouts.map(({ id, label, outcome, text }) => {
				const Icon = STANDOUT_ICONS[id];
				return (
					<li key={id} data-pick={id === "pick" || undefined}>
						<Icon size={24} aria-hidden="true" />
						<span className="overview-standout-label">{label}</span>
						<strong>{nameOf(outcome.contender_id)}</strong>
						<span className="overview-standout-text">{text}</span>
					</li>
				);
			})}
		</ul>
	);
}

const failureNote = ({ failed_runs: count }: ContenderOutcome) =>
	count > 0 ? [`${count} failed ${count === 1 ? "run" : "runs"}`] : [];

/** Every contender by three numbers. Violet is the best of a column, never a second verdict. */
function OutcomeTable({
	verdict,
	pickId,
	estimatedIds,
	nameOf,
}: {
	verdict: Verdict;
	estimatedIds: ReadonlySet<string>;
	pickId: string | null;
	nameOf: NameOf;
}) {
	const columns = overviewColumnsOf(verdict, estimatedIds);
	return (
		<Table className="overview-table">
			<caption className="sr-only">
				Right answers, wait and price of each contender
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col">Contender</TableHead>
					{columns.map((column) => (
						<TableHead
							key={column.id}
							scope="col"
							icon={COLUMN_ICONS[column.id]}
						>
							{column.label}
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{verdict.rows.map((outcome) => {
					const contenderId = outcome.contender_id;
					const notes = [...failureNote(outcome), ...outcomeNotes(outcome)];
					return (
						<TableRow key={contenderId}>
							<TableHead scope="row">
								<span className="overview-table-name">
									{nameOf(contenderId)}
									{contenderId === verdict.baseline_contender_id && (
										<span className="tag">Baseline</span>
									)}
									{contenderId === pickId && (
										<span className="tag tag-changed">Our pick</span>
									)}
								</span>
								{notes.length > 0 && (
									<span className="overview-table-notes">
										{notes.join(" · ")}
									</span>
								)}
							</TableHead>
							{columns.map((column) => {
								const isBest = column.bestIds.has(contenderId);
								const text = column.textOf(outcome);
								return (
									<TableCell key={column.id} data-best={isBest || undefined}>
										<span className="mc-mono overview-table-value">{text}</span>
										<Meter
											fraction={
												(column.valueOf(outcome) ?? 0) / (column.full || 1)
											}
											label={text}
											isBest={isBest}
										/>
									</TableCell>
								);
							})}
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	);
}

interface OverviewViewProps {
	reportQuery: UseQueryResult<ExperimentReport>;
	estimatedIds: ReadonlySet<string>;
	names: ReadonlyMap<string, string>;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplain: (metric: string) => void;
}

/** The big picture: who is best at what, then the three numbers behind it. Nothing to set. */
export function OverviewView({
	reportQuery,
	estimatedIds,
	names,
	onSearch,
	onExplain,
}: OverviewViewProps) {
	const nameOf: NameOf = (contenderId) => names.get(contenderId) ?? contenderId;
	return (
		<ReportGate query={reportQuery} label="Loading the verdict">
			{({ verdict }) => {
				const recommendation = recommendationOf(verdict);
				if (!recommendation)
					return (
						<EmptyState icon={ScaleIcon} title="No result yet">
							The result shows here when the answers of every contender are
							scored.
						</EmptyState>
					);
				const isComparison = verdict.rows.length > 1;
				const reason = reasonOf(recommendation, nameOf);
				return (
					<section className="overview" aria-labelledby={OVERVIEW_TITLE_ID}>
						<header className="overview-head">
							<h2 id={OVERVIEW_TITLE_ID} tabIndex={-1}>
								{isComparison ? (
									<VerdictLoopLabel
										concept={recommendation.isClear ? "winner" : "too_close"}
									>
										Who is best at what
									</VerdictLoopLabel>
								) : (
									"The result"
								)}
							</h2>
							{reason && <p>{reason}</p>}
						</header>
						{isComparison && (
							<Standouts
								standouts={standoutsOf(verdict, recommendation, estimatedIds)}
								nameOf={nameOf}
							/>
						)}
						<div className="overview-numbers">
							<OutcomeTable
								verdict={verdict}
								estimatedIds={estimatedIds}
								pickId={
									isComparison && recommendation.isPick
										? recommendation.pick.contender_id
										: null
								}
								nameOf={nameOf}
							/>
							<p className="hint">
								Violet is the best of its column. For the wait and the price, a
								shorter bar is better.
							</p>
							<EstimatedCostNote isShown={estimatedIds.size > 0} />
						</div>
						<footer className="overview-foot">
							<Button
								type="button"
								variant="text"
								onClick={() => onSearch({ view: "scoreboard" })}
							>
								See all the numbers
								<ArrowRightIcon size={14} aria-hidden="true" />
							</Button>
							<Button
								type="button"
								variant="text"
								onClick={() => onExplain(WINNER_TOPIC)}
							>
								<PlayIcon size={14} aria-hidden="true" />
								{WINNER_EXPLAINER_LABEL}
							</Button>
						</footer>
					</section>
				);
			}}
		</ReportGate>
	);
}
