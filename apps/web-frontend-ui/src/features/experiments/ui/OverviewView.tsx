import type { UseQueryResult } from "@tanstack/react-query";
import { formatPercent } from "@/shared/lib/format";
import { IconButton } from "@/shared/ui/IconButton";
import { Grid3x3Icon, InfoIcon } from "@/shared/ui/icons";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	duelKey,
	duelPair,
	type ExperimentDetailSearch,
} from "../model/experiment-detail-search";
import type {
	Experiment,
	ExperimentReport,
	ScoringRule,
	TieBreak,
} from "../model/experiment-types";
import { EVEN_WIN_RATE_BAND, QUALITY_MARGIN } from "../model/win-rate-matrix";
import { DuelDrawer } from "./DuelDrawer";
import { PriceOfQualityPanel } from "./PriceOfQualityPanel";
import { ReportGate } from "./ReportGate";
import { WinRateMatrix } from "./TournamentPanels";
import { VerdictPanel, WINNER_EXPLAINER_LABEL } from "./VerdictPanel";

const PERCENT = 100;
const WINNER_TOPIC = "winner";

function HeadToHeadNote({
	report,
	tieBreak,
	rule,
}: {
	report: ExperimentReport;
	tieBreak: TieBreak;
	rule: ScoringRule;
}) {
	const tieWinner = tieBreak === "cost" ? "cheaper" : "faster";
	const evenLow = Math.round((0.5 - EVEN_WIN_RATE_BAND) * PERCENT);
	const evenHigh = Math.round((0.5 + EVEN_WIN_RATE_BAND) * PERCENT);
	return (
		<p className="hint">
			{rule === "judge"
				? `A case goes to the higher score when the gap is ${Math.round(QUALITY_MARGIN * PERCENT)} points or more; otherwise the ${tieWinner} answer takes it.`
				: `Without a judge, a case goes to the answer that passed every check; otherwise the ${tieWinner} answer takes it.`}{" "}
			{report.share_decided_by_answer !== null &&
				`Quality decided ${formatPercent(report.share_decided_by_answer)} of the cases. `}
			Between {evenLow}% and {evenHigh}% the pairing is even. Violet: the row
			wins clearly. Select a cell for its cases.
		</p>
	);
}

function ReportPanels({
	experiment,
	report,
	tieBreak,
	rule,
	names,
	search,
	onSearch,
	onExplainWinner,
}: {
	experiment: Experiment;
	report: ExperimentReport;
	tieBreak: TieBreak;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	search: ExperimentDetailSearch;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplainWinner: () => void;
}) {
	const { contenders } = experiment;
	const axis = search.axis ?? report.default_price_axis;
	return (
		<>
			<VerdictPanel
				verdict={report.verdict}
				names={names}
				rule={rule}
				onExplainWinner={onExplainWinner}
			/>
			<PriceOfQualityPanel
				verdict={report.verdict}
				frontier={report.frontiers[axis]}
				names={names}
				rule={rule}
				axis={axis}
				onAxisChange={(nextAxis) => onSearch({ axis: nextAxis })}
			/>
			{contenders.length > 1 && (
				<Panel
					icon={Grid3x3Icon}
					title="Head to head: share of cases the row wins"
					titleId="experiment-head-to-head-title"
					aside={
						<IconButton
							icon={InfoIcon}
							label={WINNER_EXPLAINER_LABEL}
							onClick={onExplainWinner}
						/>
					}
				>
					<WinRateMatrix
						contenders={contenders}
						rivalries={report.rivalries}
						names={names}
						onOpenDuel={(firstId, secondId) =>
							onSearch({ duel: duelKey(firstId, secondId) })
						}
					/>
					<HeadToHeadNote report={report} tieBreak={tieBreak} rule={rule} />
				</Panel>
			)}
		</>
	);
}

interface OverviewViewProps {
	experiment: Experiment;
	reportQuery: UseQueryResult<ExperimentReport>;
	tieBreak: TieBreak;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	search: ExperimentDetailSearch;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplain: (metric: string) => void;
}

/** The answer first: the verdict and the price of quality, then the head to head evidence. */
export function OverviewView({
	experiment,
	reportQuery,
	tieBreak,
	rule,
	names,
	search,
	onSearch,
	onExplain,
}: OverviewViewProps) {
	const { contenders } = experiment;
	const openPair = duelPair(
		search.duel,
		contenders.map((contender) => contender.contender_id),
	);
	const [duelFirst, duelSecond] = openPair
		? openPair.map((contenderId) =>
				contenders.find((contender) => contender.contender_id === contenderId),
			)
		: [];
	return (
		<>
			<PanelGrid label="Overview">
				<ReportGate query={reportQuery} label="Loading the verdict">
					{(report) => (
						<ReportPanels
							experiment={experiment}
							report={report}
							tieBreak={tieBreak}
							rule={rule}
							names={names}
							search={search}
							onSearch={onSearch}
							onExplainWinner={() => onExplain(WINNER_TOPIC)}
						/>
					)}
				</ReportGate>
			</PanelGrid>
			<DuelDrawer
				experiment={experiment}
				pair={duelFirst && duelSecond ? [duelFirst, duelSecond] : null}
				names={names}
				tieBreak={tieBreak}
				rule={rule}
				onClose={() => onSearch({ duel: undefined })}
			/>
		</>
	);
}
