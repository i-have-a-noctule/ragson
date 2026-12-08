import {
	Clock,
	Coins,
	Cpu,
	GitCompareArrows,
	Grid3x3,
	Scale,
	Server,
	Trophy,
} from "lucide-react";
import { useState } from "react";
import { formatCost, formatDateTime, formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Panel, PanelGrid, type PanelSpan } from "@/shared/ui/Panel";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	duelKey,
	duelPair,
	type ExperimentDetailSearch,
} from "../model/experiment-detail-search";
import { comparableExperiments } from "../model/experiment-status";
import type {
	Experiment,
	ExperimentSummary,
	JudgeProvenance,
} from "../model/experiment-types";
import { modelsUsedRows } from "../model/models-used";
import { storesUsedRows } from "../model/stores-used";
import {
	type ScoringRule,
	standings,
	TIE_BREAKS,
	type TieBreak,
} from "../model/tournament";
import { DuelDrawer } from "./DuelDrawer";
import { StandingsList, WinRateMatrix } from "./TournamentPanels";

const COMPLETED_STATUS = "completed";

const MODELS_BESIDE_STORES_SPAN: PanelSpan = 7;
const STORES_BESIDE_MODELS_SPAN: PanelSpan = 5;
const FULL_ROW_SPAN: PanelSpan = 12;

function ModelsUsedTable({
	experiment,
	span,
}: {
	experiment: Experiment;
	span: PanelSpan;
}) {
	const rows = modelsUsedRows(experiment.providers_used ?? []);
	if (rows.length === 0) return null;
	return (
		<Panel
			icon={Cpu}
			title="Models used"
			titleId="experiment-models-title"
			span={span}
		>
			<Table>
				<caption className="sr-only">Models this experiment used</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">Role</TableHead>
						<TableHead scope="col">Model</TableHead>
						<TableHead scope="col">Connection</TableHead>
						<TableHead scope="col">Source</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((row) => (
						<TableRow key={`${row.role}|${row.model}|${row.connection}`}>
							<TableHead scope="row">{row.label}</TableHead>
							<TableCell>
								<code>{row.model}</code>
							</TableCell>
							<TableCell>{row.connection}</TableCell>
							<TableCell className="muted">{row.source}</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</Panel>
	);
}

function StoresUsedTable({
	experiment,
	span,
}: {
	experiment: Experiment;
	span: PanelSpan;
}) {
	const rows = storesUsedRows(experiment.stores_used ?? []);
	if (rows.length === 0) return null;
	return (
		<Panel
			icon={Server}
			title="Stores used"
			titleId="experiment-stores-title"
			span={span}
		>
			<Table>
				<caption className="sr-only">Stores this experiment used</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">Kind</TableHead>
						<TableHead scope="col">Store</TableHead>
						<TableHead scope="col">Version</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((row) => (
						<TableRow key={row.connectionId}>
							<TableHead scope="row">{row.kindLabel}</TableHead>
							<TableCell>{row.store}</TableCell>
							<TableCell className="muted">
								<code>{row.version}</code>
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</Panel>
	);
}

function CompareBlock({
	experiment,
	candidates,
	onCompare,
}: {
	experiment: Experiment;
	candidates: ExperimentSummary[];
	onCompare: (baselineExperimentId: string) => void;
}) {
	const comparable = comparableExperiments(candidates, experiment);
	const [chosenBaselineId, setChosenBaselineId] = useState<string | null>(null);
	const baselineExperimentId =
		chosenBaselineId ?? comparable[0]?.experiment_id ?? null;
	return (
		<Panel
			icon={GitCompareArrows}
			title="Compare with another experiment"
			titleId="experiment-compare-title"
		>
			{comparable.length === 0 ? (
				<p className="hint">
					Run another experiment on this knowledge base to compare.
				</p>
			) : (
				<div className="run-actions">
					<label className="sr-only" htmlFor="experiment-compare-baseline">
						Experiment to compare against
					</label>
					<Select
						value={baselineExperimentId ?? ""}
						onValueChange={setChosenBaselineId}
					>
						<SelectTrigger id="experiment-compare-baseline">
							<SelectValue placeholder="Pick an experiment" />
						</SelectTrigger>
						<SelectContent>
							{comparable.map((candidate) => (
								<SelectItem
									key={candidate.experiment_id}
									value={candidate.experiment_id}
								>
									{candidate.name} · {formatDateTime(candidate.created_at)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Button
						type="button"
						variant="secondary"
						disabled={baselineExperimentId === null}
						onClick={() =>
							baselineExperimentId && onCompare(baselineExperimentId)
						}
					>
						<GitCompareArrows size={14} aria-hidden="true" />
						Compare
					</Button>
				</div>
			)}
		</Panel>
	);
}

function TieBreakSwitch({
	tieBreak,
	onChange,
}: {
	tieBreak: TieBreak;
	onChange: (tieBreak: TieBreak) => void;
}) {
	return (
		<div
			className="segmented segmented-compact"
			role="radiogroup"
			aria-label="Tie-break"
		>
			{TIE_BREAKS.map((option) => (
				<label key={option.id}>
					<input
						type="radio"
						name="experiment_tie_break"
						checked={tieBreak === option.id}
						onChange={() => onChange(option.id)}
					/>
					{option.id === "latency" ? (
						<Clock size={14} aria-hidden="true" />
					) : (
						<Coins size={14} aria-hidden="true" />
					)}
					{option.label}
				</label>
			))}
		</div>
	);
}

function JudgeRecord({
	judge,
	rule,
}: {
	judge: JudgeProvenance | null | undefined;
	rule: ScoringRule;
}) {
	if (!judge)
		return (
			<p className="hint judge-record">
				<Scale size={12} aria-hidden="true" />
				{rule === "judge"
					? "This experiment does not record its judge. Re-score it to record one."
					: "No judge scored this experiment, so the checks decide every case."}
			</p>
		);
	return (
		<p className="hint judge-record">
			<Scale size={12} aria-hidden="true" />
			Judge <code>{judge.model}</code> · prompt{" "}
			<code>{judge.prompt_version}</code> ·{" "}
			{formatInt(judge.judged_answer_count)} answers judged ·{" "}
			{formatCost(judge.cost_usd)}
		</p>
	);
}

interface OverviewViewProps {
	experiment: Experiment;
	tieBreak: TieBreak;
	rule: ScoringRule;
	numbers: ReadonlyMap<string, number>;
	search: ExperimentDetailSearch;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	comparisonCandidates: ExperimentSummary[];
	onCompare: (baselineExperimentId: string) => void;
}

export function OverviewView({
	experiment,
	tieBreak,
	rule,
	numbers,
	search,
	onSearch,
	comparisonCandidates,
	onCompare,
}: OverviewViewProps) {
	const { contenders, cases } = experiment;
	const isTournament = contenders.length > 1;
	const showsBothUsedPanels =
		(experiment.providers_used ?? []).length > 0 &&
		(experiment.stores_used ?? []).length > 0;
	const ranking = standings(contenders, cases, tieBreak, rule);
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
				{isTournament && (
					<Panel
						icon={Grid3x3}
						title="Win rate, row against column"
						titleId="experiment-win-rate-title"
						span={7}
						aside={
							<TieBreakSwitch
								tieBreak={tieBreak}
								onChange={(tie) => onSearch({ tie })}
							/>
						}
					>
						<WinRateMatrix
							contenders={contenders}
							cases={cases}
							tieBreak={tieBreak}
							rule={rule}
							onOpenDuel={(firstId, secondId) =>
								onSearch({ duel: duelKey(firstId, secondId) })
							}
						/>
						<p className="hint">
							{rule === "judge"
								? "A case goes to the higher judge score when the gap is 10 points or more."
								: "Without a judge, a case goes to the answer that passed every check."}{" "}
							Otherwise the {tieBreak === "cost" ? "cheaper" : "faster"} one
							takes it. Violet: the row wins most cases. Select a cell for its
							cases.
						</p>
					</Panel>
				)}
				<Panel
					icon={Trophy}
					title="Standings"
					titleId="experiment-standings-title"
					span={isTournament ? 5 : 12}
				>
					<StandingsList
						standings={ranking}
						scorecards={experiment.scorecards ?? []}
					/>
					<p className="hint">
						W and L count the opponents beaten and lost to. The meter is the
						average win rate.
					</p>
					<JudgeRecord judge={experiment.judge} rule={rule} />
				</Panel>
				<ModelsUsedTable
					experiment={experiment}
					span={showsBothUsedPanels ? MODELS_BESIDE_STORES_SPAN : FULL_ROW_SPAN}
				/>
				<StoresUsedTable
					experiment={experiment}
					span={showsBothUsedPanels ? STORES_BESIDE_MODELS_SPAN : FULL_ROW_SPAN}
				/>
				{experiment.status === COMPLETED_STATUS && (
					<CompareBlock
						experiment={experiment}
						candidates={comparisonCandidates}
						onCompare={onCompare}
					/>
				)}
			</PanelGrid>
			<DuelDrawer
				pair={duelFirst && duelSecond ? [duelFirst, duelSecond] : null}
				numbers={numbers}
				cases={cases}
				tieBreak={tieBreak}
				rule={rule}
				onClose={() => onSearch({ duel: undefined })}
			/>
		</>
	);
}
