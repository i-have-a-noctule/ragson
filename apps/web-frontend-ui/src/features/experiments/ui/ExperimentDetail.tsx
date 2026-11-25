import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	FlaskConical,
	GitCompareArrows,
	ListChecks,
	Target,
} from "lucide-react";
import { useState } from "react";
import { useDatasets } from "@/features/datasets";
import { ProvenanceList } from "@/features/providers";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	experimentQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import {
	comparableExperiments,
	EXPERIMENT_STATUS_PILLS,
	experimentProgress,
	isExperimentActive,
} from "../model/experiment-status";
import type { Experiment, ExperimentSummary } from "../model/experiment-types";
import { CaseVerdictTable } from "./CaseVerdictTable";
import { ScorecardTable } from "./ScorecardTable";

const COMPLETED_STATUS = "completed";
const FAILED_STATUS = "failed";

interface ExperimentDetailProps {
	experimentId: string;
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
		<section className="block" aria-labelledby="experiment-compare-title">
			<div className="block-head">
				<h3 className="block-title" id="experiment-compare-title">
					<GitCompareArrows className="title-icon" aria-hidden="true" />
					Compare
				</h3>
				{comparable.length === 0 && (
					<p className="hint">
						Run another experiment on this knowledge base to compare.
					</p>
				)}
			</div>
			{comparable.length > 0 && (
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
						variant="quiet"
						disabled={baselineExperimentId === null}
						onClick={() =>
							baselineExperimentId && onCompare(baselineExperimentId)
						}
					>
						Compare
					</Button>
				</div>
			)}
		</section>
	);
}

export function ExperimentDetail({ experimentId }: ExperimentDetailProps) {
	const navigate = useNavigate();
	const experimentQuery = useQuery(experimentQueryOptions(experimentId));
	const experiments = useExperiments();
	const datasets = useDatasets();
	const compareWith = (baselineExperimentId: string) =>
		void navigate({
			to: "/experiments/$experimentId",
			params: { experimentId },
			search: { baseline: baselineExperimentId },
		});

	if (experimentQuery.isPending)
		return <span className="skeleton skeleton-node" />;
	if (experimentQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(experimentQuery.error, "Could not load this experiment.")}
				</span>
				{isRetryable(experimentQuery.error) && (
					<Button
						type="button"
						variant="quiet"
						onClick={() => void experimentQuery.refetch()}
					>
						Try again
					</Button>
				)}
			</Alert>
		);
	}
	const experiment = experimentQuery.data;
	const isDatasetDeleted =
		datasets.isSuccess &&
		!datasets.data.some(
			(dataset) => dataset.dataset_id === experiment.dataset_id,
		);
	const isActive = isExperimentActive(experiment.status);
	const progress = experimentProgress(experiment);
	const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
	const hasCategories = experiment.cases.some(
		(caseResult) => caseResult.category != null,
	);
	const judgeNote = experiment.correctness_judge_configured
		? "Correctness comes from Jev comparing each answer with its expected answer."
		: "Correctness is empty because no correctness judge was configured.";
	const candidates = experiments.data ?? [];

	return (
		<>
			<section className="block" aria-labelledby="experiment-detail-title">
				<div className="block-head">
					<h2 className="block-title" id="experiment-detail-title">
						<FlaskConical className="title-icon" aria-hidden="true" />
						{experiment.name}{" "}
						<StatusPill status={statusPill.status} label={statusPill.label} />
					</h2>
					<p className="hint">
						{experiment.knowledge_base_id} · {experiment.dataset_name}
						{isDatasetDeleted ? " (deleted)" : ""} ·{" "}
						{formatInt(experiment.cases.length)} questions ·{" "}
						{experiment.created_at ? formatDateTime(experiment.created_at) : ""}
					</p>
					<ProvenanceList providers={experiment.providers_used} />
				</div>
				{isActive && (
					<div className="field" aria-live="polite">
						<p className="hint">
							{formatInt(progress.finishedRuns)} of{" "}
							{formatInt(progress.totalRuns)} runs finished
						</p>
						<progress
							value={progress.finishedRuns}
							max={progress.totalRuns}
							aria-label="Runs finished"
						/>
					</div>
				)}
				{experiment.status === FAILED_STATUS && (
					<Alert>
						This experiment failed. Check the backend logs for the failing runs.
					</Alert>
				)}
			</section>
			{experiment.status === COMPLETED_STATUS && (
				<section
					className="block"
					aria-labelledby="experiment-scorecards-title"
				>
					<div className="block-head">
						<h3 className="block-title" id="experiment-scorecards-title">
							<Target className="title-icon" aria-hidden="true" />
							Scorecards
						</h3>
						<p className="hint">
							{judgeNote} Hover a value for its 95% confidence interval.
						</p>
					</div>
					<ScorecardTable
						scorecards={experiment.scorecards ?? []}
						baselineStrategy={experiment.baseline_strategy}
					/>
				</section>
			)}
			{!isActive && (
				<section className="block" aria-labelledby="experiment-cases-title">
					<div className="block-head">
						<h3 className="block-title" id="experiment-cases-title">
							<ListChecks className="title-icon" aria-hidden="true" />
							Every question
						</h3>
					</div>
					<CaseVerdictTable
						strategies={experiment.strategies}
						indexIds={experiment.index_ids}
						rows={experiment.cases}
						groupByCategory={hasCategories}
					/>
				</section>
			)}
			{experiment.status === COMPLETED_STATUS && (
				<CompareBlock
					experiment={experiment}
					candidates={candidates}
					onCompare={compareWith}
				/>
			)}
		</>
	);
}
