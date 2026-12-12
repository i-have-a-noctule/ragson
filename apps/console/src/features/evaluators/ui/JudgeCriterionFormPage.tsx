import { useBlocker, useNavigate } from "@tanstack/react-router";
import { Fragment, type SyntheticEvent, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	CheckIcon,
	type IconComponent,
	RotateCcwIcon,
	ScaleIcon,
	ScrollTextIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Section } from "@/shared/ui/Section";
import { StepBar } from "@/shared/ui/StepBar";
import { Textarea } from "@/shared/ui/textarea";
import {
	useRestoreJudgePrompt,
	useSaveJudgePrompt,
} from "../api/judge-prompt-queries";
import {
	EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
	type EvaluatorFormSearch,
} from "../model/evaluator-form";
import type {
	JudgePromptEntry,
	JudgePromptWrite,
} from "../model/evaluator-types";
import {
	JUDGE_CRITERION_LABELS,
	JUDGE_DATA_FIELDS,
	VERDICT_CRITERION,
} from "../model/judge-criteria";
import {
	isJudgePromptChanged,
	type JudgePromptErrors,
	judgePromptValuesOf,
	readJudgePromptForm,
} from "../model/judge-prompt-form";
import { JudgeCriterionGate } from "./JudgeCriterionGate";

interface PromptField {
	name: keyof JudgePromptWrite;
	label: string;
	icon: IconComponent;
	rows: number;
	maximumLength: number;
}

const PROMPT_FIELDS: readonly PromptField[] = [
	{
		name: "instructions",
		label: "Instruction",
		icon: ScrollTextIcon,
		rows: 8,
		maximumLength: EVALUATOR_INSTRUCTION_MAXIMUM_LENGTH,
	},
	{
		name: "pass_criterion",
		label: "Pass when",
		icon: CheckIcon,
		rows: 3,
		maximumLength: EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	},
	{
		name: "fail_criterion",
		label: "Fail when",
		icon: XIcon,
		rows: 3,
		maximumLength: EVALUATOR_CRITERION_MAXIMUM_LENGTH,
	},
];

interface JudgeCriterionFormPageProps {
	criterion: string;
	search: EvaluatorFormSearch;
}

/** Level 2: edit what the judge asks for one criterion, or go back to the default text. */
export function JudgeCriterionFormPage({
	criterion,
	search,
}: JudgeCriterionFormPageProps) {
	return (
		<JudgeCriterionGate criterion={criterion}>
			{(entry) => (
				<JudgeCriterionForm
					// A restore changes the stored text, so the form starts again from it.
					key={entry.updated_at ?? "default"}
					entry={entry}
					search={search}
				/>
			)}
		</JudgeCriterionGate>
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
	const navigate = useNavigate();
	const savePrompt = useSaveJudgePrompt(criterion);
	const restorePrompt = useRestoreJudgePrompt(criterion);
	const initial = judgePromptValuesOf(entry);
	const [values, setValues] = useState(initial);
	const [errors, setErrors] = useState<JudgePromptErrors>({});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const hasSaved = useRef(false);
	const isDirty = isJudgePromptChanged(initial, values);
	const leaveBlocker = useBlocker({
		shouldBlockFn: () => isDirty && !hasSaved.current,
		enableBeforeUnload: () => isDirty && !hasSaved.current,
		withResolver: true,
	});
	const cameFromDetails = search.from === "details";
	const goBack = () =>
		void (cameFromDetails
			? navigate({ to: "/evals/judge/$criterion", params: { criterion } })
			: navigate({ to: "/evals" }));

	const save = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFailureMessage(null);
		const read = readJudgePromptForm(values);
		setErrors(read.ok ? {} : read.errors);
		if (!read.ok) return;
		hasSaved.current = true;
		try {
			await savePrompt.mutateAsync(read.write);
			goBack();
		} catch (error) {
			hasSaved.current = false;
			setFailureMessage(messageOf(error, "The criterion could not be saved."));
		}
	};
	const restore = async () => {
		setFailureMessage(null);
		try {
			await restorePrompt.mutateAsync();
		} catch (error) {
			setFailureMessage(messageOf(error, "The default could not be restored."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				{cameFromDetails ? (
					<BackLink
						to="/evals/judge/$criterion"
						params={{ criterion }}
						label={label}
					/>
				) : (
					<BackLink to="/evals" label="Evals" />
				)}
				<PageHeader
					icon={ScaleIcon}
					title={`Edit ${label}`}
					titleId="judge-form-page-title"
					description="Write what the judge checks for this criterion, and when the answer passes or fails."
				/>
				<form
					className="prompt-form"
					aria-labelledby="judge-form-title"
					noValidate
					onSubmit={(event) => void save(event)}
				>
					<StepBar
						heading={
							<h2 className="panel-title" id="judge-form-title">
								<ScaleIcon className="title-icon" aria-hidden="true" />
								Instruction and criteria
							</h2>
						}
						actions={
							<>
								{entry.is_edited && (
									<ConfirmButton
										variant="quiet"
										tone="danger"
										labelIcon={RotateCcwIcon}
										label="Restore default"
										confirmLabel="Restore and lose the edit"
										onConfirm={restore}
									/>
								)}
								<Button type="button" variant="quiet" onClick={goBack}>
									<XIcon size={14} aria-hidden="true" />
									Cancel
								</Button>
								<Button
									type="submit"
									variant="primary"
									disabled={savePrompt.isPending}
									aria-busy={savePrompt.isPending || undefined}
								>
									<CheckIcon size={14} aria-hidden="true" />
									Save criterion
								</Button>
							</>
						}
					/>
					{leaveBlocker.status === "blocked" && (
						<Alert tone="notice">
							<span>
								This criterion is not saved. Leave and lose your changes?
							</span>
							<span className="run-actions">
								<Button
									type="button"
									variant="quiet"
									onClick={() => leaveBlocker.reset()}
								>
									<ArrowLeftIcon size={14} aria-hidden="true" />
									Stay here
								</Button>
								<Button
									type="button"
									variant="quiet"
									tone="danger"
									onClick={() => leaveBlocker.proceed()}
								>
									<ArrowRightIcon size={14} aria-hidden="true" />
									Leave without saving
								</Button>
							</span>
						</Alert>
					)}
					{failureMessage && <Alert>{failureMessage}</Alert>}
					<Alert tone="notice">
						{criterion === VERDICT_CRITERION &&
							"Correct decides the verdict of every experiment with a judge. "}
						New experiments use this text. Experiments that ran keep their
						scores until you re-score them.
					</Alert>
					<Section icon={ScaleIcon} title={label} titleId="judge-fields-title">
						<div className="prompt-fields">
							{PROMPT_FIELDS.map((field) => (
								<JudgePromptTextField
									key={field.name}
									field={field}
									value={values[field.name]}
									error={errors[field.name]}
									onChange={(text) =>
										setValues((current) => ({ ...current, [field.name]: text }))
									}
								/>
							))}
						</div>
					</Section>
					<div className="section-stack">
						<Section
							icon={ScrollTextIcon}
							title="Data the judge receives"
							titleId="judge-data-title"
						>
							<p className="hint">
								Name these fields in the instruction. They are not placeholders.
							</p>
							<dl className="knowledge-base-facts">
								{JUDGE_DATA_FIELDS.map((field) => (
									<Fragment key={field.name}>
										<dt>
											<code>{field.name}</code>
										</dt>
										<dd>{field.description}</dd>
									</Fragment>
								))}
							</dl>
						</Section>
					</div>
				</form>
			</div>
		</div>
	);
}

function JudgePromptTextField({
	field,
	value,
	error,
	onChange,
}: {
	field: PromptField;
	value: string;
	error: string | undefined;
	onChange: (text: string) => void;
}) {
	const id = `judge-${field.name}`;
	return (
		<div className="field">
			<Label htmlFor={id} icon={field.icon}>
				{field.label}
			</Label>
			<Textarea
				id={id}
				rows={field.rows}
				value={value}
				maxLength={field.maximumLength}
				onChange={(event) => onChange(event.target.value)}
				aria-invalid={error ? true : undefined}
				aria-describedby={`${id}-hint`}
			/>
			<p className="hint" id={`${id}-hint`}>
				{`${value.length} of ${field.maximumLength} characters`}
			</p>
			{error && (
				<p className="field-error" role="alert">
					{error}
				</p>
			)}
		</div>
	);
}
