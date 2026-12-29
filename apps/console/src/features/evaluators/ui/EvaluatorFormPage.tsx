import { useQuery } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useLayoutEffect, useRef, useState } from "react";
import { CodingAgentMark, CodingAgentOption } from "@/features/mcp";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import {
	CheckIcon,
	DocumentIcon,
	PencilIcon,
	PlusIcon,
	ScaleIcon,
	ScrollTextIcon,
	TagIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Loader } from "@/shared/ui/Loader";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StepBar } from "@/shared/ui/StepBar";
import { Textarea } from "@/shared/ui/textarea";
import { UnsavedWorkAlert } from "@/shared/ui/UnsavedWorkAlert";
import {
	useCreateEvaluator,
	useUpdateEvaluator,
} from "../api/evaluator-mutations";
import { evaluatorQueryOptions, useEvaluators } from "../api/evaluator-queries";
import {
	copyValuesOf,
	EMPTY_EVALUATOR_FORM,
	EVALUATOR_AGENT_PROMPT,
	EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
	type EvaluatorFormErrors,
	type EvaluatorFormSearch,
	type EvaluatorFormValues,
	type EvaluatorWriteMode,
	evaluatorFormReturn,
	formValuesOf,
	isFormChanged,
	readEvaluatorForm,
} from "../model/evaluator-form";
import {
	placeholderOf,
	withPlaceholderAt,
} from "../model/evaluator-placeholders";
import type { EvaluatorVariable } from "../model/evaluator-types";
import { EvaluatorTrialSection } from "./EvaluatorTrialSection";

interface EvaluatorFormPageProps {
	/** None on the new screen; the saved evaluator on the edit screen. */
	evaluatorId: string | null;
	search: EvaluatorFormSearch;
}

/** Level 2: write a new evaluator or edit a saved one, and try it before save. */ import { customMetricLoop } from "./custom-metric-loop";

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
		<EvaluatorForm
			key={evaluatorId ?? copied?.evaluator_id ?? "new"}
			evaluatorId={evaluatorId}
			initial={initial}
			search={search}
			variables={list.data.variables}
		/>
	);
}

interface EvaluatorFormProps extends EvaluatorFormPageProps {
	initial: EvaluatorFormValues;
	variables: EvaluatorVariable[];
}

function EvaluatorForm({
	evaluatorId,
	initial,
	search,
	variables,
}: EvaluatorFormProps) {
	const navigate = useNavigate();
	const create = useCreateEvaluator();
	const update = useUpdateEvaluator(evaluatorId ?? "");
	const [values, setValues] = useState(initial);
	// Only a new metric offers the coding agent; an edit or a copy opens on the form.
	const [writeMode, setWriteMode] = useState<EvaluatorWriteMode>(
		evaluatorId || search.copyOf ? "here" : "coding_agent",
	);
	const usesCodingAgent = writeMode === "coding_agent";
	const [errors, setErrors] = useState<EvaluatorFormErrors>({});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const instructionRef = useRef<HTMLTextAreaElement>(null);
	const pendingCaret = useRef<number | null>(null);
	const hasSaved = useRef(false);
	const isDirty = isFormChanged(initial, values);
	const leaveBlocker = useBlocker({
		shouldBlockFn: () => isDirty && !hasSaved.current,
		enableBeforeUnload: () => isDirty && !hasSaved.current,
		withResolver: true,
	});
	const variableNames = variables.map((variable) => variable.name);
	const formReturn = evaluatorFormReturn(search, evaluatorId);
	const back =
		formReturn.screen === "details" ? (
			<BackLink
				to="/evals/$evaluatorId"
				params={{ evaluatorId: formReturn.evaluatorId }}
				label="Metric"
			/>
		) : (
			<BackLink
				to="/evals"
				search={{ metric: formReturn.metric }}
				label="Evals"
			/>
		);
	const goBack = () => {
		if (formReturn.screen === "details")
			void navigate({
				to: "/evals/$evaluatorId",
				params: { evaluatorId: formReturn.evaluatorId },
			});
		else void navigate({ to: "/evals", search: { metric: formReturn.metric } });
	};
	const isSaving = create.isPending || update.isPending;
	const change =
		(field: keyof EvaluatorFormValues) =>
		(event: { target: { value: string } }) =>
			setValues((current) => ({ ...current, [field]: event.target.value }));

	// The caret moves only after React writes the new instruction, or the browser resets it.
	useLayoutEffect(() => {
		const caret = pendingCaret.current;
		const textarea = instructionRef.current;
		const isWritten =
			textarea !== null && textarea.value === values.instruction;
		if (caret === null || !isWritten) return;
		pendingCaret.current = null;
		textarea.focus();
		textarea.setSelectionRange(caret, caret);
	}, [values.instruction]);

	const insertPlaceholder = (name: string) => {
		const caret =
			instructionRef.current?.selectionStart ?? values.instruction.length;
		const insertion = withPlaceholderAt(values.instruction, caret, name);
		pendingCaret.current = insertion.caret;
		setValues((current) => ({
			...current,
			instruction: insertion.instruction,
		}));
	};

	const save = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (usesCodingAgent) return;
		setFailureMessage(null);
		const read = readEvaluatorForm(values, variableNames);
		if (!read.ok) {
			setErrors(read.errors);
			return;
		}
		setErrors({});
		try {
			if (evaluatorId) {
				await update.mutateAsync(read.write);
				hasSaved.current = true;
				goBack();
				return;
			}
			const created = await create.mutateAsync(read.write);
			hasSaved.current = true;
			void navigate({
				to: "/evals",
				search: { metric: created.evaluator_id },
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "The metric could not be saved."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				{back}
				<PageHeader
					icon={ScaleIcon}
					title={evaluatorId ? `Edit ${initial.name}` : "New metric"}
					titleId="evaluator-form-page-title"
					description="Write what the decision model checks in every answer, and when the answer passes or fails."
				/>
				<form
					className="prompt-form"
					aria-labelledby="evaluator-form-title"
					onSubmit={(event) => void save(event)}
				>
					<StepBar
						heading={
							<h2 className="panel-title" id="evaluator-form-title">
								{usesCodingAgent ? (
									<CodingAgentMark className="title-icon" />
								) : (
									<ScaleIcon className="title-icon" aria-hidden="true" />
								)}
								{usesCodingAgent
									? "How to write it"
									: "Instruction and criteria"}
							</h2>
						}
						actions={
							<>
								<Button type="button" variant="quiet" onClick={goBack}>
									<XIcon size={14} aria-hidden="true" />
									Cancel
								</Button>
								{!usesCodingAgent && (
									<Button type="submit" variant="primary" disabled={isSaving}>
										<CheckIcon size={14} aria-hidden="true" />
										Save metric
									</Button>
								)}
							</>
						}
					/>
					{leaveBlocker.status === "blocked" && (
						<UnsavedWorkAlert
							onStay={() => leaveBlocker.reset()}
							onLeave={() => leaveBlocker.proceed()}
						>
							This metric is not saved. Leave and lose your changes?
						</UnsavedWorkAlert>
					)}
					{failureMessage && <Alert>{failureMessage}</Alert>}
					{!evaluatorId && (
						<fieldset className="choice-grid">
							<legend className="sr-only">How to write it</legend>
							<CodingAgentOption
								name="evaluator-write-mode"
								value="coding_agent"
								checked={usesCodingAgent}
								summary="Your agent asks you what to check and when an answer passes or fails, writes the instruction and saves it through MCP."
								prompt={EVALUATOR_AGENT_PROMPT}
								onChoose={() => setWriteMode("coding_agent")}
							/>
							<ChoiceCard
								name="evaluator-write-mode"
								value="here"
								checked={!usesCodingAgent}
								icon={<PencilIcon size={16} aria-hidden="true" />}
								title="Write it here"
								summary="Write the instruction and the criteria in this form, and try them on sample answers before you save."
								facts={["Try it before saving"]}
								onChoose={() => setWriteMode("here")}
							/>
						</fieldset>
					)}
					{!usesCodingAgent && (
						<div className="section-stack">
							<div className="prompt-fields">
								<div className="field">
									<Label htmlFor="evaluator-name" icon={TagIcon}>
										Metric name
									</Label>
									<Input
										id="evaluator-name"
										value={values.name}
										onChange={change("name")}
										aria-invalid={errors.name ? true : undefined}
										aria-describedby="evaluator-name-hint"
									/>
									<p className="hint" id="evaluator-name-hint">
										Shows on Evals, in New experiment and as a Scoreboard
										column.
									</p>
									{errors.name && <p className="field-error">{errors.name}</p>}
								</div>
								<div className="field">
									<Label htmlFor="evaluator-description" icon={DocumentIcon}>
										Metric description
									</Label>
									<Input
										id="evaluator-description"
										value={values.description}
										onChange={change("description")}
										aria-invalid={errors.description ? true : undefined}
									/>
									{errors.description && (
										<p className="field-error">{errors.description}</p>
									)}
								</div>
								<div className="field">
									<LoopLabel loop={customMetricLoop}>
										<Label
											htmlFor="evaluator-instruction"
											icon={ScrollTextIcon}
										>
											Instruction
										</Label>
									</LoopLabel>
									<Textarea
										id="evaluator-instruction"
										ref={instructionRef}
										rows={8}
										value={values.instruction}
										maxLength={EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH}
										onChange={change("instruction")}
										aria-invalid={errors.instruction ? true : undefined}
										aria-describedby="evaluator-instruction-hint"
									/>
									<div className="evaluator-variables">
										{variables.map((variable) => (
											<Button
												key={variable.name}
												type="button"
												variant="text"
												title={variable.description}
												aria-label={`Insert ${placeholderOf(variable.name)}: ${variable.description}`}
												onClick={() => insertPlaceholder(variable.name)}
											>
												<PlusIcon size={14} aria-hidden="true" />
												<span className="mc-mono">
													{placeholderOf(variable.name)}
												</span>
											</Button>
										))}
									</div>
									<p className="hint" id="evaluator-instruction-hint">
										{`Each placeholder takes the value of the case. An answer whose case has no value for a placeholder is not scored. ${values.instruction.length} of ${EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH} characters.`}
									</p>
									{errors.instruction && (
										<p className="field-error">{errors.instruction}</p>
									)}
								</div>
								<div className="field">
									<Label htmlFor="evaluator-pass" icon={CheckIcon}>
										Pass when
									</Label>
									<Textarea
										id="evaluator-pass"
										rows={2}
										value={values.pass_criterion}
										maxLength={EVALUATOR_CRITERION_MAXIMUM_LENGTH}
										onChange={change("pass_criterion")}
										aria-invalid={errors.pass_criterion ? true : undefined}
									/>
									{errors.pass_criterion && (
										<p className="field-error">{errors.pass_criterion}</p>
									)}
								</div>
								<div className="field">
									<Label htmlFor="evaluator-fail" icon={XIcon}>
										Fail when
									</Label>
									<Textarea
										id="evaluator-fail"
										rows={2}
										value={values.fail_criterion}
										maxLength={EVALUATOR_CRITERION_MAXIMUM_LENGTH}
										onChange={change("fail_criterion")}
										aria-invalid={errors.fail_criterion ? true : undefined}
									/>
									{errors.fail_criterion && (
										<p className="field-error">{errors.fail_criterion}</p>
									)}
								</div>
							</div>
							<EvaluatorTrialSection
								values={values}
								variableNames={variableNames}
							/>
						</div>
					)}
				</form>
			</div>
		</div>
	);
}
