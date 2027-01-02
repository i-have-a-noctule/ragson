import { useBlocker } from "@tanstack/react-router";
import { type ReactNode, type SyntheticEvent, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { useViewStart } from "@/shared/hooks/useViewStart";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	CheckIcon,
	DocumentIcon,
	ScrollTextIcon,
	TagIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StepBar } from "@/shared/ui/StepBar";
import { StepTabs } from "@/shared/ui/StepTabs";
import { UnsavedWorkAlert } from "@/shared/ui/UnsavedWorkAlert";
import {
	type EvaluatorFormErrors,
	type EvaluatorFormValues,
	isFormChanged,
	variablesSent,
} from "../model/evaluator-form";
import type { EvaluatorWrite } from "../model/evaluator-types";
import {
	METRIC_STEP_SUMMARIES,
	METRIC_STEP_TITLES,
	type MetricFormStep,
	PROMPT_STARTERS,
	stepBlocker,
	stepWithError,
} from "../model/metric-form-steps";
import { METRIC_STAGES } from "../model/metric-stages";
import type { PromptSyntax, PromptVariable } from "../model/prompt-variables";
import { MetricTestStep } from "./MetricTestStep";
import { PromptEditor } from "./PromptEditor";
import { type PromptPart, PromptSheet } from "./PromptSheet";

interface MetricFormProps {
	mode: "new" | "edit";
	steps: readonly MetricFormStep[];
	initial: EvaluatorFormValues;
	/** The variables that the prompt can use. */
	variables: readonly PromptVariable[];
	syntax: PromptSyntax;
	ruleSyntax: PromptSyntax;
	/** The judge gets every value on each call; a metric of the user gets only the ones its prompt names. */
	sendsEveryVariable: boolean;
	errorsOf: (values: EvaluatorFormValues) => EvaluatorFormErrors;
	trialMetricOf: (values: EvaluatorFormValues) => EvaluatorWrite;
	testNote?: string;
	/** What the user should know before a save, for example which experiments use the text. */
	notice?: ReactNode;
	saveLabel?: string;
	/** The actions beside Cancel and Save, for example Restore default. */
	actions?: ReactNode;
	/** Saves, then goes to the next screen. An error keeps the form open. */
	onSave: (values: EvaluatorFormValues) => Promise<void>;
	onCancel: () => void;
}

const PART_OF_STEP: Partial<Record<MetricFormStep, PromptPart>> = {
	prompt: "check",
	rules: "rules",
};

/** The guided form of a metric: its steps in the step bar, the open step, and the whole prompt beside it. */
export function MetricForm({
	mode,
	steps,
	initial,
	variables,
	syntax,
	ruleSyntax,
	sendsEveryVariable,
	errorsOf,
	trialMetricOf,
	testNote,
	notice,
	saveLabel = "Save metric",
	actions,
	onSave,
	onCancel,
}: MetricFormProps) {
	const isNew = mode === "new";
	const [values, setValues] = useState(initial);
	const [step, setStep] = useState<MetricFormStep>("prompt");
	useViewStart(step);
	const [showsErrors, setShowsErrors] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const hasSaved = useRef(false);
	const isDirty = isFormChanged(initial, values);
	const leaveBlocker = useBlocker({
		shouldBlockFn: () => isDirty && !hasSaved.current,
		enableBeforeUnload: () => isDirty && !hasSaved.current,
		withResolver: true,
	});
	const variableNames = variables.map((variable) => variable.name);
	const errors = errorsOf(values);
	const shownErrors = showsErrors ? errors : {};
	const position = steps.indexOf(step);
	const nextStep = steps[position + 1];
	const previousStep = steps[position - 1];

	const open = (target: MetricFormStep) => {
		setShowsErrors(false);
		setStep(target);
	};
	const change = (field: keyof EvaluatorFormValues) => (value: string) =>
		setValues((current) => ({ ...current, [field]: value }));

	const goNext = () => {
		if (!nextStep) return;
		if (stepBlocker(steps, nextStep, errors) === null) open(nextStep);
		else setShowsErrors(true);
	};

	const save = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		// Enter in a field of an early step means "continue", not "save a metric that has no name".
		if (isNew && nextStep) {
			goNext();
			return;
		}
		setFailureMessage(null);
		const unfinished = stepWithError(steps, errors);
		if (unfinished) {
			setStep(unfinished);
			setShowsErrors(true);
			return;
		}
		setIsSaving(true);
		hasSaved.current = true;
		try {
			await onSave(values);
		} catch (error) {
			hasSaved.current = false;
			setFailureMessage(messageOf(error, "The metric could not be saved."));
		} finally {
			setIsSaving(false);
		}
	};

	const sentVariables = sendsEveryVariable
		? variables
		: variables.filter((variable) =>
				variablesSent(values.instruction).includes(variable.name),
			);

	return (
		<form
			className="metric-form"
			aria-label={isNew ? "New metric" : "Edit metric"}
			noValidate
			onSubmit={(event) => void save(event)}
		>
			<StepBar
				heading={
					<StepTabs
						label="Steps of the metric"
						current={step}
						onStep={open}
						steps={steps.map((option) => ({
							step: option,
							title: METRIC_STEP_TITLES[option],
							summary: METRIC_STEP_SUMMARIES[option],
							isDone: isNew && steps.indexOf(option) < position,
							blocker: stepBlocker(steps, option, errors),
						}))}
					/>
				}
				actions={
					<>
						{actions}
						{isNew && previousStep ? (
							<Button
								type="button"
								variant="quiet"
								onClick={() => open(previousStep)}
							>
								<ArrowLeftIcon size={14} aria-hidden="true" />
								Back
							</Button>
						) : (
							<Button type="button" variant="quiet" onClick={onCancel}>
								<XIcon size={14} aria-hidden="true" />
								Cancel
							</Button>
						)}
						{isNew && nextStep ? (
							// The key keeps a click on Next from landing on the submit button that takes its place.
							<Button
								key="next"
								type="button"
								variant="primary"
								onClick={goNext}
							>
								{`Next: ${METRIC_STEP_TITLES[nextStep]}`}
								<ArrowRightIcon size={14} aria-hidden="true" />
							</Button>
						) : (
							<Button
								key="save"
								type="submit"
								variant="primary"
								disabled={isSaving}
								aria-busy={isSaving || undefined}
							>
								<CheckIcon size={14} aria-hidden="true" />
								{saveLabel}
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
			{notice && <Alert tone="notice">{notice}</Alert>}
			<div className="metric-form-body">
				<div className="metric-form-step">
					{step === "prompt" && (
						<>
							<StepHeading title="What must the AI check in every answer?">
								Write one yes or no question. Yes must mean a good answer.
							</StepHeading>
							<PromptEditor
								id="metric-prompt"
								label="Evaluation prompt"
								icon={ScrollTextIcon}
								value={values.instruction}
								syntax={syntax}
								variables={variables}
								variableNames={variableNames}
								placeholder="Does the answer tell the reader what to do next?"
								hint="A violet word is a variable: a blank that Ragson fills with the text of each answer."
								error={shownErrors.instruction}
								onChange={change("instruction")}
							/>
							{isNew && (
								<StarterPicker
									instruction={values.instruction}
									onPick={setValues}
								/>
							)}
						</>
					)}
					{step === "rules" && (
						<>
							<StepHeading title="When does an answer pass?">
								Write what the AI must see in the answer. Clear rules give
								steady scores.
							</StepHeading>
							<PromptEditor
								id="metric-pass"
								label="Pass when"
								icon={CheckIcon}
								value={values.pass_criterion}
								syntax={ruleSyntax}
								variables={sentVariables}
								variableNames={variableNames}
								placeholder="The answer names one clear action that the reader can take."
								error={shownErrors.pass_criterion}
								onChange={change("pass_criterion")}
							/>
							<PromptEditor
								id="metric-fail"
								label="Fail when"
								icon={XIcon}
								value={values.fail_criterion}
								syntax={ruleSyntax}
								variables={sentVariables}
								variableNames={variableNames}
								placeholder="The answer gives facts, but no action."
								error={shownErrors.fail_criterion}
								onChange={change("fail_criterion")}
							/>
						</>
					)}
					{/* The test stays mounted, so its scores are still there after a look at another step. */}
					<div className="metric-form-step" hidden={step !== "test"}>
						<StepHeading title="Does it score the way you expect?">
							The test runs your prompt on real model calls and saves nothing.
							{testNote && ` ${testNote}`}
						</StepHeading>
						<MetricTestStep metric={trialMetricOf(values)} />
					</div>
					{step === "name" && (
						<>
							<StepHeading title="How should this metric show?">
								The name is its column on the Scoreboard. The AI never reads it.
							</StepHeading>
							<TextField
								id="metric-name"
								label="Metric name"
								icon={TagIcon}
								value={values.name}
								placeholder="Gives a next step"
								error={shownErrors.name}
								onChange={change("name")}
							/>
							<TextField
								id="metric-description"
								label="Metric description (optional)"
								icon={DocumentIcon}
								value={values.description}
								placeholder="The answer tells the reader what to do next."
								error={shownErrors.description}
								onChange={change("description")}
							/>
						</>
					)}
				</div>
				<aside className="metric-form-prompt">
					<PromptSheet
						prompt={{
							instruction: values.instruction,
							pass: values.pass_criterion,
							fail: values.fail_criterion,
						}}
						syntax={syntax}
						ruleSyntax={ruleSyntax}
						variableNames={variableNames}
						title="What the AI gets for one answer"
						initialView={syntax === "judge" ? "variables" : "example"}
						currentPart={PART_OF_STEP[step]}
					/>
				</aside>
			</div>
		</form>
	);
}

function StepHeading({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<header className="metric-form-heading">
			<h2>{title}</h2>
			<p>{children}</p>
		</header>
	);
}

/** One example for each step of the pipeline. It leaves once the user writes their own prompt. */
function StarterPicker({
	instruction,
	onPick,
}: {
	instruction: string;
	onPick: (values: EvaluatorFormValues) => void;
}) {
	const isUntouched =
		instruction.trim() === "" ||
		PROMPT_STARTERS.some(({ values }) => values.instruction === instruction);
	if (!isUntouched) return null;
	return (
		<fieldset className="metric-starters">
			<legend>Or start from an example</legend>
			{PROMPT_STARTERS.map(({ stage, values }) => (
				<label key={stage} className="metric-starter">
					<input
						type="radio"
						name="metric-starter"
						className="sr-only"
						checked={values.instruction === instruction}
						onChange={() => onPick(values)}
					/>
					<span className="metric-starter-stage">
						{METRIC_STAGES.find((info) => info.stage === stage)?.label}
					</span>
					<span className="metric-starter-text">
						<b>{values.name}</b>
						<span>{values.description}</span>
					</span>
				</label>
			))}
		</fieldset>
	);
}

function TextField({
	id,
	label,
	icon,
	value,
	placeholder,
	error,
	onChange,
}: {
	id: string;
	label: string;
	icon: typeof TagIcon;
	value: string;
	placeholder: string;
	error?: string;
	onChange: (value: string) => void;
}) {
	return (
		<div className="field">
			<Label htmlFor={id} icon={icon}>
				{label}
			</Label>
			<Input
				id={id}
				value={value}
				placeholder={placeholder}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? `${id}-error` : undefined}
				onChange={(event) => onChange(event.target.value)}
			/>
			{error && (
				<p className="field-error" id={`${id}-error`} role="alert">
					{error}
				</p>
			)}
		</div>
	);
}
