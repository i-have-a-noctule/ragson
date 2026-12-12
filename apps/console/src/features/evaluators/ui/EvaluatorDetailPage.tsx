import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	CheckIcon,
	PencilIcon,
	RotateCcwIcon,
	ScaleIcon,
	ScrollTextIcon,
	TrashIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Section } from "@/shared/ui/Section";
import { useDeleteEvaluators } from "../api/evaluator-mutations";
import { evaluatorQueryOptions } from "../api/evaluator-queries";
import {
	EVALUATOR_SOURCE_LABELS,
	isSavedEvaluator,
} from "../model/evaluator-form";

const EVALUATORS_TAB_SEARCH = { tab: "evaluators" } as const;

/** Level 2: one evaluator, its instruction, its criteria and its version. */
export function EvaluatorDetailPage({ evaluatorId }: { evaluatorId: string }) {
	const navigate = useNavigate();
	const detail = useQuery(evaluatorQueryOptions(evaluatorId));
	const deleteEvaluators = useDeleteEvaluators();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const evaluator = detail.data;

	const remove = async () => {
		setFailureMessage(null);
		try {
			const result = await deleteEvaluators.mutateAsync([evaluatorId]);
			const failure = batchFailureMessage(result, () => evaluator?.name ?? "");
			if (failure) setFailureMessage(failure);
			else void navigate({ to: "/prompts", search: EVALUATORS_TAB_SEARCH });
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The evaluator could not be deleted."),
			);
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				<BackLink
					to="/prompts"
					search={EVALUATORS_TAB_SEARCH}
					label="Prompts"
				/>
				<PageHeader
					icon={ScaleIcon}
					title={evaluator?.name ?? "Evaluator"}
					titleId="evaluator-detail-title"
					description={evaluator?.description || undefined}
					actions={
						evaluator &&
						isSavedEvaluator(evaluator) && (
							<>
								<Button asChild variant="secondary">
									<Link
										to="/prompts/evaluators/$evaluatorId/edit"
										params={{ evaluatorId }}
										search={{ from: "details" }}
									>
										<PencilIcon size={14} aria-hidden="true" />
										Edit
									</Link>
								</Button>
								<ConfirmButton
									variant="quiet"
									tone="danger"
									labelIcon={TrashIcon}
									label="Delete"
									confirmLabel="Delete for good"
									confirmNote="Experiments that ran with it keep their copy."
									onConfirm={remove}
								/>
							</>
						)
					}
				/>
				{failureMessage && <Alert>{failureMessage}</Alert>}
				{detail.isPending && (
					<Loader size="page" motion="pulse" label="Loading the evaluator" />
				)}
				{detail.isError && (
					<Alert>
						<span>
							{messageOf(detail.error, "Could not load this evaluator.")}
						</span>
						{isRetryable(detail.error) && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => void detail.refetch()}
							>
								<RotateCcwIcon size={14} aria-hidden="true" />
								Try again
							</Button>
						)}
					</Alert>
				)}
				{evaluator && (
					<div className="section-stack">
						<Section
							icon={ScrollTextIcon}
							title="Instruction"
							titleId="evaluator-instruction-title"
							aside={
								<span className="mc-sub mc-mono">
									{`${EVALUATOR_SOURCE_LABELS[evaluator.source]} · ${evaluator.version}`}
								</span>
							}
						>
							<p className="hint">
								The decision model reads this with the values of each case in
								place of the placeholders, then returns the probability that the
								answer passes.
							</p>
							<pre className="prompt-text scroll-visible">
								{evaluator.instruction}
							</pre>
						</Section>
						<Section
							icon={CheckIcon}
							title="Pass when"
							titleId="evaluator-pass-title"
						>
							<p className="evaluator-criterion">{evaluator.pass_criterion}</p>
						</Section>
						<Section
							icon={XIcon}
							title="Fail when"
							titleId="evaluator-fail-title"
						>
							<p className="evaluator-criterion">{evaluator.fail_criterion}</p>
						</Section>
					</div>
				)}
			</div>
		</div>
	);
}
