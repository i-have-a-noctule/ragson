import { Link } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import { PlusIcon, RotateCcwIcon, ScaleIcon } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useEvaluators } from "../api/evaluator-queries";
import { useJudgePrompts } from "../api/judge-prompt-queries";
import {
	type Metric,
	metricOfEvaluator,
	metricsInOrder,
} from "../model/metrics";
import { MetricTable } from "./MetricTable";

interface EvalsPageProps {
	/** The metrics that Ragson measures by itself; the route passes them in because experiments depends on this feature. */
	measuredMetrics: readonly Metric[];
	loopOf: (metric: Metric) => ConceptLoop;
}

/** Level 1: every metric in one table, by the step of the RAG pipeline that it tells about. */
export function EvalsPage({ measuredMetrics, loopOf }: EvalsPageProps) {
	const evaluators = useEvaluators();
	const judgePrompts = useJudgePrompts();
	const loadError = evaluators.error ?? judgePrompts.error;
	const metrics = metricsInOrder([
		...measuredMetrics,
		...(evaluators.data?.evaluators ?? []).map(metricOfEvaluator),
	]);
	const editedJudgeIds = (judgePrompts.data ?? [])
		.filter((prompt) => prompt.is_edited)
		.map((prompt) => prompt.criterion);

	return (
		<div className="workspace-section">
			<PageHeader
				icon={ScaleIcon}
				title="Evals"
				titleId="evals-title"
				description="Each answer gets one score per metric. If Correct is low, look for the step that failed."
				actions={
					<Button asChild variant="primary">
						<Link to="/evals/new">
							<PlusIcon size={14} aria-hidden="true" />
							New metric
						</Link>
					</Button>
				}
			/>
			{loadError && (
				<Alert>
					<span>
						{`Some metrics did not load. ${messageOf(loadError, "The server gave no reason.")}`}
					</span>
					<Button
						type="button"
						variant="quiet"
						onClick={() => {
							void evaluators.refetch();
							void judgePrompts.refetch();
						}}
					>
						<RotateCcwIcon size={14} aria-hidden="true" />
						Try again
					</Button>
				</Alert>
			)}
			<MetricTable
				metrics={metrics}
				editedJudgeIds={editedJudgeIds}
				isPending={evaluators.isPending || judgePrompts.isPending}
				loopOf={loopOf}
			/>
		</div>
	);
}
