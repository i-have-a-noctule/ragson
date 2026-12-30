import type { UseQueryResult } from "@tanstack/react-query";
import { formatInt, formatPercent } from "@/shared/lib/format";
import { EmptyState } from "@/shared/ui/EmptyState";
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
import { tieWordOf } from "../model/tie-break";
import { tieTotalsOf } from "../model/tie-examples";
import { DuelDrawer } from "./DuelDrawer";
import { WINNER_EXPLAINER_LABEL } from "./OverviewView";
import { ReportGate } from "./ReportGate";
import { TieBreakExample } from "./TieBreakExample";
import { WinRateMatrix } from "./TournamentPanels";
import { VerdictLoopLabel } from "./VerdictLoopLabel";

const WINNER_TOPIC = "winner";

interface HeadToHeadViewProps {
	experiment: Experiment;
	reportQuery: UseQueryResult<ExperimentReport>;
	tieBreak: TieBreak;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	search: ExperimentDetailSearch;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplain: (metric: string) => void;
}

/** The tie rule on a real tie, then the win rate of each pairing, which that rule changes. */
export function HeadToHeadView({
	experiment,
	reportQuery,
	tieBreak,
	rule,
	names,
	search,
	onSearch,
	onExplain,
}: HeadToHeadViewProps) {
	const { contenders } = experiment;
	if (contenders.length < 2)
		return (
			<EmptyState icon={Grid3x3Icon} title="Only one contender">
				Run an experiment with two contenders or more to see who beats whom.
			</EmptyState>
		);
	const openPair = duelPair(
		search.duel,
		contenders.map((contender) => contender.contender_id),
	);
	const [duelFirst, duelSecond] = (openPair ?? []).map((contenderId) =>
		contenders.find((contender) => contender.contender_id === contenderId),
	);
	return (
		<>
			<ReportGate query={reportQuery} label="Loading the win rates">
				{(report) => {
					const { ties, shared } = tieTotalsOf(report.rivalries);
					const evenBand = report.rivalries[0]?.even_band;
					return (
						<>
							<TieBreakExample
								cases={experiment.cases}
								tieBreak={tieBreak}
								rule={rule}
								names={names}
								onChange={(tie) => onSearch({ tie })}
							/>
							<PanelGrid label="Head to head">
								<Panel
									icon={Grid3x3Icon}
									title={
										<VerdictLoopLabel concept="winner">
											{`How often the row wins, with ties going to the ${tieWordOf(tieBreak)} answer`}
										</VerdictLoopLabel>
									}
									titleId="experiment-head-to-head-title"
									aside={
										<IconButton
											icon={InfoIcon}
											label={WINNER_EXPLAINER_LABEL}
											onClick={() => onExplain(WINNER_TOPIC)}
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
									<p className="hint">
										{`${formatInt(ties)} of ${formatInt(shared)} comparisons here are ties, so ${tieBreak === "cost" ? "cost" : "speed"} decides them. A contender with more right answers can lose here. Violet: the row wins clearly. `}
										{evenBand &&
											`Between ${formatPercent(evenBand.low)} and ${formatPercent(evenBand.high)}, the two are even. `}
										Select a cell to see its questions.
									</p>
								</Panel>
							</PanelGrid>
						</>
					);
				}}
			</ReportGate>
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
