import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { ScaleIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	useCreateEvaluator,
	useUpdateEvaluator,
} from "../api/evaluator-mutations";
import { evaluatorQueryOptions, useEvaluators } from "../api/evaluator-queries";
import {
	copyValuesOf,
	EMPTY_EVALUATOR_FORM,
	EVALUATOR_AGENT_PROMPT,
	type EvaluatorFormSearch,
	type EvaluatorFormValues,
	formOriginOf,
	formValuesOf,
	readEvaluatorForm,
} from "../model/evaluator-form";
import { trialMetricOf } from "../model/evaluator-trial";
import type { EvaluatorVariable } from "../model/evaluator-types";
import { WRITTEN_METRIC_STEPS } from "../model/metric-form-steps";
import { MetricForm } from "./MetricForm";
import { MetricBackLink, useMetricReturn } from "./metric-return";

interface EvaluatorFormPageProps {
	/** None on the new screen; the saved evaluator on the edit screen. */
	evaluatorId: string | null;
	search: EvaluatorFormSearch;
}

/** Level 2: write a new metric or edit one of the user, step by step. */
export function EvaluatorFormPage({
	evaluatorId,
	search,
}: EvaluatorFormPageProps) {
	const existing = useQuery({
		...evaluatorQueryOptions(evaluatorId ?? ""),
		enabled: evaluatorId !== null,
	});
	const list = useEvaluators();
	if (list.isPending || (evaluatorId !== null && existing.isPending))
		return <Loader size="page" motion="pulse" label="Loading the metric" />;
	if (list.isError)
		return (
			<Alert>{messageOf(list.error, "Could not load the metrics.")}</Alert>
		);
	if (evaluatorId !== null && existing.isError)
		return (
			<Alert>{messageOf(existing.error, "Could not load this metric.")}</Alert>
		);
	const copied = list.data.evaluators.find(
		(evaluator) => evaluator.evaluator_id === search.copyOf,
	);
	const initial = existing.data
		? formValuesOf(existing.data)
		: copied
			? copyValuesOf(copied)
			: EMPTY_EVALUATOR_FORM;
	return (
		<WrittenMetricForm
			key={evaluatorId ?? copied?.evaluator_id ?? "new"}
			evaluatorId={evaluatorId}
			copiedName={copied?.name ?? null}
			initial={initial}
			search={search}
			variables={list.data.variables}
		/>
	);
}

interface WrittenMetricFormProps extends EvaluatorFormPageProps {
	/** The ready-made metric whose prompt fills the form. */
	copiedName: string | null;
	initial: EvaluatorFormValues;
	variables: EvaluatorVariable[];
}

function WrittenMetricForm({
	evaluatorId,
	copiedName,
	initial,
	search,
	variables,
}: WrittenMetricFormProps) {
	const navigate = useNavigate();
	const create = useCreateEvaluator();
	const update = useUpdateEvaluator(evaluatorId ?? "");
	const originId = formOriginOf(search, evaluatorId);
	const goBack = useMetricReturn(originId);
	const variableNames = variables.map((variable) => variable.name);
	const editedName = evaluatorId ? initial.name : copiedName;

	const save = async (values: EvaluatorFormValues) => {
		const read = readEvaluatorForm(values, variableNames);
		if (!read.ok) return;
		if (evaluatorId) {
			await update.mutateAsync(read.write);
			goBack();
			return;
		}
		const created = await create.mutateAsync(read.write);
		await navigate({
			to: "/evals/$metricId",
			params: { metricId: created.evaluator_id },
		});
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				<MetricBackLink metricId={originId} />
				<PageHeader
					icon={ScaleIcon}
					title={editedName ? `Edit ${editedName}` : "New metric"}
					titleId="evaluator-form-page-title"
					description="A metric is a prompt that an AI runs on every answer of an experiment. It gives one score."
					actions={
						editedName === null && (
							<CopyPromptButton
								prompt={EVALUATOR_AGENT_PROMPT}
								variant="secondary"
								label="Copy prompt for my coding agent"
							/>
						)
					}
				/>
				<MetricForm
					mode={editedName ? "edit" : "new"}
					saveLabel={copiedName ? "Save as new metric" : undefined}
					notice={
						copiedName &&
						`${copiedName} comes with Ragson and does not change. Your version is saved as a new metric.`
					}
					steps={WRITTEN_METRIC_STEPS}
					initial={initial}
					variables={variables}
					syntax="placeholder"
					ruleSyntax="reference"
					sendsEveryVariable={false}
					errorsOf={(values) => {
						const read = readEvaluatorForm(values, variableNames);
						return read.ok ? {} : read.errors;
					}}
					trialMetricOf={trialMetricOf}
					onSave={save}
					onCancel={goBack}
				/>
			</div>
		</div>
	);
}
