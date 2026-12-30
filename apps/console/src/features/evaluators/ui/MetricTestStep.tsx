import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ConnectionName, ModelName, useProviders } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatCost, formatPercent } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	ArrowRightIcon,
	CpuIcon,
	FlaskIcon,
	PlayIcon,
	RotateCcwIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import { useEvaluatorTrial } from "../api/evaluator-mutations";
import {
	isPass,
	isTrialReady,
	type TrialTarget,
	type TrialTargetKind,
	trialActionLabel,
	trialCallText,
} from "../model/evaluator-trial";
import type {
	EvaluatorTrialAnswer,
	EvaluatorTrialResult,
	EvaluatorWrite,
} from "../model/evaluator-types";
import { TRIAL_QUESTION, TRIAL_SAMPLES } from "../model/trial-samples";
import { AnswerPickerDrawer } from "./AnswerPickerDrawer";

const TARGET_OPTIONS: { kind: TrialTargetKind; label: string }[] = [
	{ kind: "samples", label: "Two sample answers" },
	{ kind: "answer", label: "An answer of mine" },
];

/** The test of a metric before save: which model runs it, which answers it scores, and the scores. */
export function MetricTestStep({ metric }: { metric: EvaluatorWrite }) {
	const providers = useProviders();
	const trial = useEvaluatorTrial();
	const [kind, setKind] = useState<TrialTargetKind>("samples");
	const [answer, setAnswer] = useState<EvaluatorTrialAnswer | null>(null);
	const [pickedQuestion, setPickedQuestion] = useState<string | null>(null);
	const [isPicking, setIsPicking] = useState(false);
	const [testedKey, setTestedKey] = useState<string | null>(null);
	const target: TrialTarget = kind === "samples" ? { kind } : { kind, answer };
	const model =
		providers.status === "ready"
			? (providers.defaults.defaults.decision ?? null)
			: null;
	// The name changes no score, so a new name keeps the results.
	const currentKey = JSON.stringify([
		metric.instruction,
		metric.pass_criterion,
		metric.fail_criterion,
		target,
	]);
	const isCurrent = testedKey === currentKey;
	const results = isCurrent && trial.data ? trial.data.results : [];

	const run = () => {
		const trialTarget =
			target.kind === "samples" ? { kind: "samples" as const } : target.answer;
		if (trialTarget === null) return;
		setTestedKey(currentKey);
		trial.mutate({ evaluator: metric, target: trialTarget });
	};

	return (
		<div className="metric-test">
			<Section
				icon={CpuIcon}
				title="Model that runs the test"
				titleId="metric-test-model"
				aside={
					<Button asChild variant="text">
						<Link to="/providers">
							Change in Models
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				}
			>
				{providers.status === "loading" && (
					<Loader size="inline" label="Loading the model" />
				)}
				{providers.status === "failed" && (
					<Alert>
						<span>{providers.message}</span>
						<Button type="button" variant="quiet" onClick={providers.retry}>
							<RotateCcwIcon size={14} aria-hidden="true" />
							Try again
						</Button>
					</Alert>
				)}
				{providers.status === "ready" &&
					(model ? (
						<TestModel
							model={model.model}
							connection={providers.connections.find(
								(candidate) => candidate.connection_id === model.connection_id,
							)}
						/>
					) : (
						<Alert tone="notice">
							No decision model is set, so the test can not run. Choose one in
							Models.
						</Alert>
					))}
			</Section>
			<Section
				icon={FlaskIcon}
				title="Answers to score"
				titleId="metric-test-answers"
				aside={
					<Button
						type="button"
						variant="secondary"
						disabled={
							model === null || !isTrialReady(target) || trial.isPending
						}
						aria-busy={trial.isPending || undefined}
						onClick={run}
					>
						<PlayIcon size={14} aria-hidden="true" />
						{trialActionLabel(target)}
					</Button>
				}
			>
				<div
					className="segmented segmented-compact"
					role="radiogroup"
					aria-label="Answers to score"
				>
					{TARGET_OPTIONS.map((option) => (
						<label key={option.kind}>
							<input
								type="radio"
								name="metric-test-target"
								checked={kind === option.kind}
								onChange={() => setKind(option.kind)}
							/>
							{option.label}
						</label>
					))}
				</div>
				{kind === "samples" ? (
					<>
						<p className="metric-test-question">
							<span>Question</span>
							{TRIAL_QUESTION}
						</p>
						<ul className="metric-test-answers">
							{TRIAL_SAMPLES.map((sample) => (
								<TestedAnswer
									key={sample.label}
									label={sample.label}
									answer={sample.answer}
									isRunning={trial.isPending}
									result={results.find(({ label }) => label === sample.label)}
								/>
							))}
						</ul>
					</>
				) : (
					<>
						<p className="metric-test-question">
							<span>Question</span>
							{pickedQuestion ?? "Pick one answer of a finished experiment."}
							<Button
								type="button"
								variant="text"
								onClick={() => setIsPicking(true)}
							>
								{answer ? "Pick another answer" : "Pick an answer"}
								<ArrowRightIcon size={14} aria-hidden="true" />
							</Button>
						</p>
						{answer && trial.isPending && (
							<Loader size="inline" label="Scoring the answer" />
						)}
						<ul className="metric-test-answers">
							{results.map((result) => (
								<TestedAnswer
									key={result.label}
									label={result.label}
									answer={result.answer}
									isRunning={false}
									result={result}
								/>
							))}
						</ul>
					</>
				)}
				{testedKey !== null && !isCurrent && (
					<p className="hint" role="status">
						Something changed after the last test. Run it again to see the new
						scores.
					</p>
				)}
				{isCurrent && trial.isError && (
					<Alert>
						{messageOf(trial.error, "The test could not score the answers.")}
					</Alert>
				)}
				{isCurrent && trial.data && (
					<p className="hint" role="status">
						{`Done: ${trialCallText(trial.data.results.length)}, ${formatCost(trial.data.cost_usd)}. The score is how sure the AI is that the answer passes.`}
					</p>
				)}
			</Section>
			<AnswerPickerDrawer
				isOpen={isPicking}
				onClose={() => setIsPicking(false)}
				onPick={(picked, question) => {
					setAnswer(picked);
					setPickedQuestion(question);
					setIsPicking(false);
				}}
			/>
		</div>
	);
}

type Connection = Parameters<typeof ConnectionName>[0]["connection"];

function TestModel({
	model,
	connection,
}: {
	model: string;
	connection: Connection | undefined;
}) {
	return (
		<dl className="metric-test-model">
			<div>
				<dt>Provider</dt>
				<dd>
					{connection ? (
						<ConnectionName connection={connection} />
					) : (
						"This connection is gone"
					)}
				</dd>
			</div>
			<div>
				<dt>Decision model</dt>
				<dd>
					<ModelName model={model} providerType={connection?.provider_type} />
				</dd>
			</div>
			<div>
				<dt>Who pays</dt>
				<dd>Your account at this provider</dd>
			</div>
		</dl>
	);
}

function TestedAnswer({
	label,
	answer,
	isRunning,
	result,
}: {
	label: string;
	answer: string;
	isRunning: boolean;
	result: EvaluatorTrialResult | undefined;
}) {
	return (
		<li>
			<div>
				<b>{label}</b>
				<p>{answer}</p>
			</div>
			<div className="metric-test-score">
				{isRunning ? (
					<Loader size="inline" label={`Scoring the ${label.toLowerCase()}`} />
				) : (
					<TestScore result={result} />
				)}
			</div>
		</li>
	);
}

function TestScore({ result }: { result: EvaluatorTrialResult | undefined }) {
	if (!result) return <span>Not tested</span>;
	if (result.score === null)
		return <span title={result.reason}>Not applicable</span>;
	return (
		<>
			<b>{formatPercent(result.score)}</b>
			<span data-pass={isPass(result.score) || undefined}>
				{isPass(result.score) ? "Passes" : "Fails"}
			</span>
		</>
	);
}
