import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	ArrowDownIcon,
	ArrowRightIcon,
	ArrowUpIcon,
	CoinsIcon,
	CopyIcon,
	InfoIcon,
	PencilIcon,
	TrashIcon,
	TrophyIcon,
} from "@/shared/ui/icons";
import { useDeleteEvaluators } from "../api/evaluator-mutations";
import { VERDICT_CRITERION } from "../model/judge-criteria";
import { type Metric, SCORER_NAMES } from "../model/metrics";
import { MetricFlow } from "./MetricFlow";
import { SCORER_ICONS } from "./metric-scorer-icons";

interface MetricDetailProps {
	metric: Metric;
	/** The user changed the text of this judge metric. */
	isReworded: boolean;
}

/** The right side of Evals: the metric of the chosen row, how one answer gets its score and what the score means. */
export function MetricDetail({ metric, isReworded }: MetricDetailProps) {
	const isHigherBetter = metric.better === "higher";
	const ScorerIcon = SCORER_ICONS[metric.scorer];
	const DirectionIcon = isHigherBetter ? ArrowUpIcon : ArrowDownIcon;
	return (
		<article className="metric-detail" aria-labelledby="metric-detail-title">
			<header className="metric-head">
				<div>
					<p className="metric-eyebrow">Metric</p>
					<h2 id="metric-detail-title">
						{metric.label}
						{metric.id === VERDICT_CRITERION && (
							<span className="tag metric-winner-tag">
								<TrophyIcon size={12} aria-hidden="true" />
								Picks the winner
							</span>
						)}
						{isReworded && <span className="tag tag-changed">Changed</span>}
					</h2>
					<p className="metric-question">{metric.question}</p>
					<ul className="metric-facts">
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
					</ul>
				</div>
				<MetricActions key={metric.id} metric={metric} />
			</header>
			<MetricFlow metric={metric} />
			<div className="metric-meanings">
				<section>
					<h3>{isHigherBetter ? "A low score means" : "A high score means"}</h3>
					<p>{metric.badMeaning}</p>
				</section>
				<section>
					<h3>{isHigherBetter ? "A high score means" : "A low score means"}</h3>
					<p>{metric.goodMeaning}</p>
				</section>
			</div>
		</article>
	);
}

function MetricActions({ metric }: { metric: Metric }) {
	if (metric.scorer === "judge")
		return (
			<div className="metric-actions">
				<Button asChild variant="text">
					<Link
						to="/evals/judge/$criterion/edit"
						params={{ criterion: metric.id }}
					>
						<PencilIcon size={14} aria-hidden="true" />
						Edit its question
					</Link>
				</Button>
				<Button asChild variant="text">
					<Link to="/evals/judge/$criterion" params={{ criterion: metric.id }}>
						Instruction
						<ArrowRightIcon size={14} aria-hidden="true" />
					</Link>
				</Button>
				<ExplainAction metricId={metric.id} />
			</div>
		);
	if (metric.scorer === "written_by_you")
		return <WrittenMetricActions metric={metric} />;
	if (metric.scorer === "ready_made")
		return (
			<div className="metric-actions">
				<Button asChild variant="text">
					<Link to="/evals/new" search={{ copyOf: metric.id }}>
						<CopyIcon size={14} aria-hidden="true" />
						Copy and change
					</Link>
				</Button>
				<InstructionLink evaluatorId={metric.id} />
			</div>
		);
	return (
		<div className="metric-actions">
			<ExplainAction metricId={metric.id} />
		</div>
	);
}

function ExplainAction({ metricId }: { metricId: string }) {
	return (
		<Button asChild variant="text">
			<Link
				to="/evals"
				search={{ metric: metricId, explain: metricId }}
				replace
				resetScroll={false}
			>
				<InfoIcon size={14} aria-hidden="true" />
				Full explanation
			</Link>
		</Button>
	);
}

function InstructionLink({ evaluatorId }: { evaluatorId: string }) {
	return (
		<Button asChild variant="text">
			<Link to="/evals/$evaluatorId" params={{ evaluatorId }}>
				Instruction and version
				<ArrowRightIcon size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}

function WrittenMetricActions({ metric }: { metric: Metric }) {
	const navigate = useNavigate();
	const deleteEvaluators = useDeleteEvaluators();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const remove = async () => {
		setFailureMessage(null);
		try {
			const result = await deleteEvaluators.mutateAsync([metric.id]);
			const failure = batchFailureMessage(result, () => metric.label);
			if (failure) setFailureMessage(failure);
			else void navigate({ to: "/evals", replace: true, resetScroll: false });
		} catch (error) {
			setFailureMessage(messageOf(error, "The metric could not be deleted."));
		}
	};
	return (
		<div className="metric-actions">
			<Button asChild variant="text">
				<Link to="/evals/$evaluatorId/edit" params={{ evaluatorId: metric.id }}>
					<PencilIcon size={14} aria-hidden="true" />
					Edit
				</Link>
			</Button>
			<InstructionLink evaluatorId={metric.id} />
			<ConfirmButton
				icon={TrashIcon}
				variant="text"
				tone="danger"
				label={`Delete ${metric.label}`}
				confirmLabel="Delete for good"
				confirmNote="Experiments that ran with it keep their copy."
				onConfirm={remove}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</div>
	);
}
