import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useRoleDefault } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatCost, formatPercent } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon, FlaskIcon, PlayIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { useEvaluatorTrial } from "../api/evaluator-mutations";
import {
	type EvaluatorFormValues,
	readEvaluatorForm,
} from "../model/evaluator-form";
import {
	isTrialReady,
	type TrialTarget,
	type TrialTargetKind,
	trialActionLabel,
	trialCallCount,
	trialCallText,
} from "../model/evaluator-trial";
import type {
	EvaluatorTrial,
	EvaluatorTrialAnswer,
} from "../model/evaluator-types";
import { AnswerPickerDrawer } from "./AnswerPickerDrawer";

const TARGET_OPTIONS: { kind: TrialTargetKind; label: string }[] = [
	{ kind: "samples", label: "Sample answers" },
	{ kind: "answer", label: "A real answer" },
];

interface EvaluatorTrialSectionProps {
	values: EvaluatorFormValues;
	variableNames: readonly string[];
}

/** Try it: scores sample answers or one stored answer with the evaluator as written, before save. */
export function EvaluatorTrialSection({
	values,
	variableNames,
}: EvaluatorTrialSectionProps) {
	const decisionModel = useRoleDefault("decision");
	const trial = useEvaluatorTrial();
	const [kind, setKind] = useState<TrialTargetKind>("samples");
	const [answer, setAnswer] = useState<EvaluatorTrialAnswer | null>(null);
	const [pickedQuestion, setPickedQuestion] = useState<string | null>(null);
	const [isPicking, setIsPicking] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const target: TrialTarget = kind === "samples" ? { kind } : { kind, answer };
	const callCount = trialCallCount(target);

	const run = () => {
		setFormError(null);
		const read = readEvaluatorForm(values, variableNames);
		if (!read.ok) {
			setFormError(
				Object.values(read.errors)[0] ?? "Fix the evaluator before you try it.",
			);
			return;
		}
		const trialTarget =
			target.kind === "samples" ? { kind: "samples" as const } : target.answer;
		if (trialTarget === null) return;
		trial.mutate({ evaluator: read.write, target: trialTarget });
	};

	return (
		<Section
			icon={FlaskIcon}
			title="Try it"
			titleId="evaluator-trial-title"
			aside={
				<Button
					type="button"
					variant="secondary"
					disabled={
						decisionModel === null || !isTrialReady(target) || trial.isPending
					}
					aria-busy={trial.isPending || undefined}
					onClick={run}
				>
					<PlayIcon size={14} aria-hidden="true" />
					{trialActionLabel(target)}
				</Button>
			}
		>
			<p className="hint">
				{`The trial makes ${trialCallText(callCount)} to the decision model of Models and saves nothing.`}
			</p>
			{decisionModel === null && (
				<Alert tone="notice">
					<span>
						No decision model is set, so the trial can not score an answer.
					</span>
					<Button asChild variant="text">
						<Link to="/providers">
							Open Models
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				</Alert>
			)}
			<div
				className="segmented segmented-compact"
				role="radiogroup"
				aria-label="Answers to try"
			>
				{TARGET_OPTIONS.map((option) => (
					<label key={option.kind}>
						<input
							type="radio"
							name="evaluator_trial_target"
							checked={kind === option.kind}
							onChange={() => setKind(option.kind)}
						/>
						{option.label}
					</label>
				))}
			</div>
			{kind === "answer" && (
				<p className="hint">
					{answer
						? `${pickedQuestion ?? answer.case_id} `
						: "No answer chosen yet. "}
					<Button
						type="button"
						variant="text"
						onClick={() => setIsPicking(true)}
					>
						{answer ? "Pick another answer" : "Pick an answer"}
						<ArrowRightIcon size={12} aria-hidden="true" />
					</Button>
				</p>
			)}
			{formError && <Alert>{formError}</Alert>}
			{trial.isError && (
				<Alert>
					{messageOf(trial.error, "The trial could not score the answers.")}
				</Alert>
			)}
			{trial.data && <TrialResults trial={trial.data} />}
			<AnswerPickerDrawer
				isOpen={isPicking}
				onClose={() => setIsPicking(false)}
				onPick={(picked, question) => {
					setAnswer(picked);
					setPickedQuestion(question);
					setIsPicking(false);
				}}
			/>
		</Section>
	);
}

function TrialResults({ trial }: { trial: EvaluatorTrial }) {
	return (
		<div className="evaluator-trial-results">
			{trial.results.map((result) => (
				<div key={result.label} className="evaluator-trial-result">
					<span className="evaluator-trial-label">{result.label}</span>
					<span className="mc-mono" title={result.reason}>
						{result.score === null
							? "Not applicable"
							: formatPercent(result.score)}
					</span>
					<span className="evaluator-trial-answer" title={result.answer}>
						{result.answer}
					</span>
				</div>
			))}
			<p className="mc-sub mc-mono">
				{`${trialCallText(trial.results.length)} · ${formatCost(trial.cost_usd)}`}
			</p>
		</div>
	);
}
