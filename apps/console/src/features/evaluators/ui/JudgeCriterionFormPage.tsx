import { useState } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { RotateCcwIcon, ScaleIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	useJudgePrompts,
	useRestoreJudgePrompt,
	useSaveJudgePrompt,
} from "../api/judge-prompt-queries";
import {
	type EvaluatorFormSearch,
	type EvaluatorFormValues,
	formOriginOf,
} from "../model/evaluator-form";
import { trialMetricOfJudge } from "../model/evaluator-trial";
import type {
	JudgeCriterion,
	JudgePromptEntry,
} from "../model/evaluator-types";
import {
	JUDGE_CRITERION_LABELS,
	JUDGE_DATA_FIELDS,
	VERDICT_CRITERION,
} from "../model/judge-criteria";
import {
	judgeFormErrorsOf,
	judgeFormValuesOf,
	judgePromptWriteOf,
} from "../model/judge-prompt-form";
import { JUDGE_METRIC_STEPS } from "../model/metric-form-steps";
import { MetricForm } from "./MetricForm";
import { MetricBackLink, useMetricReturn } from "./metric-return";

const JUDGE_VARIABLE_NAMES = JUDGE_DATA_FIELDS.map((field) => field.name);

interface JudgeCriterionFormPageProps {
	criterion: JudgeCriterion;
	search: EvaluatorFormSearch;
}

/** Level 2: edit the prompt of one judge metric, or go back to the default text. */
export function JudgeCriterionFormPage({
	criterion,
	search,
}: JudgeCriterionFormPageProps) {
	const judgePrompts = useJudgePrompts();
	if (judgePrompts.isPending)
		return <Loader size="page" motion="pulse" label="Loading the metric" />;
	const entry = judgePrompts.data?.find(
		(candidate) => candidate.criterion === criterion,
	);
	if (entry)
		return (
			<JudgeCriterionForm
				// A restore changes the stored text, so the form starts again from it.
				key={entry.updated_at ?? "default"}
				entry={entry}
				search={search}
			/>
		);
	return (
		<div className="workspace-section">
			<BackLink to="/evals" label="Evals" />
			<Alert>
				<span>
					{messageOf(judgePrompts.error, "Could not load the judge.")}
				</span>
				{isRetryable(judgePrompts.error) && (
					<Button
						type="button"
						variant="quiet"
						onClick={() => void judgePrompts.refetch()}
					>
						<RotateCcwIcon size={14} aria-hidden="true" />
						Try again
					</Button>
				)}
			</Alert>
		</div>
	);
}

function JudgeCriterionForm({
	entry,
	search,
}: {
	entry: JudgePromptEntry;
	search: EvaluatorFormSearch;
}) {
	const { criterion } = entry;
	const label = JUDGE_CRITERION_LABELS[criterion];
	const savePrompt = useSaveJudgePrompt(criterion);
	const restorePrompt = useRestoreJudgePrompt(criterion);
	const [restoreFailure, setRestoreFailure] = useState<string | null>(null);
	const originId = formOriginOf(search, criterion);
	const goBack = useMetricReturn(originId);

	const save = async (values: EvaluatorFormValues) => {
		await savePrompt.mutateAsync(judgePromptWriteOf(values));
		goBack();
	};
	const restore = async () => {
		setRestoreFailure(null);
		try {
			await restorePrompt.mutateAsync();
		} catch (error) {
			setRestoreFailure(messageOf(error, "The default could not be restored."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				<MetricBackLink metricId={originId} />
				<PageHeader
					icon={ScaleIcon}
					title={`Edit ${label}`}
					titleId="judge-form-page-title"
					description="This prompt belongs to the AI judge, which scores every answer of an experiment."
				/>
				{restoreFailure && <Alert>{restoreFailure}</Alert>}
				<MetricForm
					mode="edit"
					steps={JUDGE_METRIC_STEPS}
					initial={judgeFormValuesOf(entry, label)}
					variables={JUDGE_DATA_FIELDS}
					syntax="judge"
					ruleSyntax="judge"
					sendsEveryVariable
					errorsOf={judgeFormErrorsOf}
					trialMetricOf={(values) =>
						trialMetricOfJudge(values, JUDGE_VARIABLE_NAMES)
					}
					testNote="An experiment asks the four judge metrics in one call, so its score can differ a little."
					notice={`${criterion === VERDICT_CRITERION ? "Correct picks the winner of every experiment with a judge. " : ""}New experiments use the text that you save. Older ones keep their scores until you re-score them.`}
					actions={
						entry.is_edited && (
							<ConfirmButton
								variant="quiet"
								tone="danger"
								labelIcon={RotateCcwIcon}
								label="Restore default"
								confirmLabel="Restore and lose the edit"
								onConfirm={restore}
							/>
						)
					}
					onSave={save}
					onCancel={goBack}
				/>
			</div>
		</div>
	);
}
