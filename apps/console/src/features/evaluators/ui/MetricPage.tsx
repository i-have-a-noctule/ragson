import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	CoinsIcon,
	PlayIcon,
	RotateCcwIcon,
	RouteIcon,
	ScaleIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useDeleteEvaluators } from "../api/evaluator-mutations";
import { useEvaluators } from "../api/evaluator-queries";
import { useJudgePrompts } from "../api/judge-prompt-queries";
import type {
	JudgePromptEntry,
	JudgePromptWrite,
} from "../model/evaluator-types";
import { JUDGE_DATA_FIELDS } from "../model/judge-criteria";
import { METRIC_STAGES } from "../model/metric-stages";
import {
	METRIC_RUN_TEXTS,
	type Metric,
	metricOfEvaluator,
	SCORER_NAMES,
} from "../model/metrics";
import { EditPromptLink } from "./EditPromptLink";
import { EvaluatorPrompt } from "./EvaluatorPrompt";
import { MetricFlow } from "./MetricFlow";
import { MetricTags } from "./MetricTags";
import { SCORER_ICONS } from "./metric-scorer-icons";
import { type MetricPrompt, PromptSheet } from "./PromptSheet";

interface MetricPageProps {
	metricId: string;
	measuredMetrics: readonly Metric[];
	/** The animated diagram of the metric; the route passes it in because experiments depends on this feature. */
	explainer: ReactNode;
}

/** Level 2: one metric. A prompt shows as the AI reads it; a formula shows how it gets its score. */
export function MetricPage({
	metricId,
	measuredMetrics,
	explainer,
}: MetricPageProps) {
	const evaluators = useEvaluators();
	const judgePrompts = useJudgePrompts();
	const evaluator = evaluators.data?.evaluators.find(
		(candidate) => candidate.evaluator_id === metricId,
	);
	const judgePrompt = judgePrompts.data?.find(
		(candidate) => candidate.criterion === metricId,
	);
	const metric = evaluator
		? metricOfEvaluator(evaluator)
		: measuredMetrics.find((candidate) => candidate.id === metricId);
	const query = metric?.scorer === "judge" ? judgePrompts : evaluators;
	const needsQuery = !metric || metric.scorer === "judge";

	if (needsQuery && query.isPending)
		return <Loader size="page" motion="pulse" label="Loading the metric" />;
	if (!metric || (needsQuery && query.isError))
		return (
			<div className="workspace-section">
				<BackLink to="/evals" label="Evals" />
				<Alert>
					<span>
						{query.isError
							? messageOf(query.error, "Could not load this metric.")
							: "This metric does not exist. It was deleted, or the link is wrong."}
					</span>
					{query.isError && (
						<Button
							type="button"
							variant="quiet"
							onClick={() => void query.refetch()}
						>
							<RotateCcwIcon size={14} aria-hidden="true" />
							Try again
						</Button>
					)}
				</Alert>
			</div>
		);

	return (
		<div className="workspace-section">
			<div className="history-detail">
				<BackLink to="/evals" label="Evals" />
				<MetricHeader
					metric={metric}
					isEdited={judgePrompt?.is_edited ?? false}
				/>
				<MetricFacts metric={metric} version={evaluator?.version} />
				{explainer}
				{evaluator && <EvaluatorPrompt evaluator={evaluator} />}
				{judgePrompt && <JudgePrompts entry={judgePrompt} />}
				{metric.measurement && (
					<MetricFlow
						key={metric.id}
						metric={metric}
						measurement={metric.measurement}
					/>
				)}
			</div>
		</div>
	);
}

function MetricHeader({
	metric,
	isEdited,
}: {
	metric: Metric;
	isEdited: boolean;
}) {
	const navigate = useNavigate();
	const deleteEvaluators = useDeleteEvaluators();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const remove = async () => {
		setFailureMessage(null);
		try {
			const result = await deleteEvaluators.mutateAsync([metric.id]);
			const failure = batchFailureMessage(result, () => metric.label);
			if (failure) setFailureMessage(failure);
			else void navigate({ to: "/evals" });
		} catch (error) {
			setFailureMessage(messageOf(error, "The metric could not be deleted."));
		}
	};
	return (
		<>
			<PageHeader
				icon={ScaleIcon}
				title={
					<span className="metric-title">
						{metric.label}
						<MetricTags metric={metric} isEdited={isEdited} />
					</span>
				}
				titleId="metric-title"
				description={metric.question}
				actions={
					<>
						{metric.scorer === "written_by_you" && (
							<ConfirmButton
								variant="quiet"
								tone="danger"
								labelIcon={TrashIcon}
								label="Delete"
								confirmLabel="Delete for good"
								confirmNote="Experiments that ran with it keep their copy."
								onConfirm={remove}
							/>
						)}
						{metric.measurement === null && (
							<Button asChild variant="secondary">
								<EditPromptLink metric={metric} from="details" />
							</Button>
						)}
					</>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</>
	);
}

function MetricFacts({
	metric,
	version,
}: {
	metric: Metric;
	version: string | undefined;
}) {
	const isHigherBetter = metric.better === "higher";
	const ScorerIcon = SCORER_ICONS[metric.scorer];
	const DirectionIcon = isHigherBetter ? ArrowUpIcon : ArrowDownIcon;
	const stage = METRIC_STAGES.find((info) => info.stage === metric.stage);
	return (
		<ul className="metric-facts">
			<li>
				<RouteIcon size={14} aria-hidden="true" />
				{`Pipeline step: ${stage?.label}`}
			</li>
			<li>
				<ScorerIcon size={14} aria-hidden="true" />
				{`Scored by: ${SCORER_NAMES[metric.scorer]}`}
			</li>
			<li>
				<DirectionIcon size={14} aria-hidden="true" />
				{isHigherBetter ? "Higher is better" : "Lower is better"}
			</li>
			<li>
				<CoinsIcon size={14} aria-hidden="true" />
				{metric.cost}
			</li>
			<li title={METRIC_RUN_TEXTS[metric.runs].hint ?? undefined}>
				<PlayIcon size={14} aria-hidden="true" />
				{`Runs: ${METRIC_RUN_TEXTS[metric.runs].label.toLowerCase()}`}
			</li>
			{version && (
				<li>
					<TagIcon size={14} aria-hidden="true" />
					Version <span className="mc-mono">{version}</span>
				</li>
			)}
		</ul>
	);
}

const JUDGE_VARIABLE_NAMES = JUDGE_DATA_FIELDS.map((field) => field.name);

const judgeSheetOf = (prompt: JudgePromptWrite): MetricPrompt => ({
	instruction: prompt.instructions,
	pass: prompt.pass_criterion,
	fail: prompt.fail_criterion,
});

/** The prompt in use, and under an edited one the default that the editor can restore. */
function JudgePrompts({ entry }: { entry: JudgePromptEntry }) {
	return (
		<>
			<PromptSheet
				prompt={judgeSheetOf(entry)}
				syntax="judge"
				ruleSyntax="judge"
				variableNames={JUDGE_VARIABLE_NAMES}
			/>
			{entry.is_edited && (
				<PromptSheet
					prompt={judgeSheetOf(entry.default)}
					syntax="judge"
					ruleSyntax="judge"
					variableNames={JUDGE_VARIABLE_NAMES}
					title="Default prompt, not in use"
				/>
			)}
		</>
	);
}
