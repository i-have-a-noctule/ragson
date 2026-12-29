import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { DocumentIcon, PlayIcon } from "@/shared/ui/icons";
import { type Metric, type MetricScorer, SCORER_NAMES } from "../model/metrics";
import {
	SAMPLE_ANSWER_LABELS,
	SAMPLE_QUESTION,
	type SampleAnswerId,
} from "../model/sample-answers";
import { SCORER_ICONS } from "./metric-scorer-icons";

const SAMPLE_CHOICES: readonly SampleAnswerId[] = ["good", "weak"];
const INPUT_DELAY_MS = 110;

const decisionOf = ({
	scorer,
	question,
}: Pick<Metric, "scorer" | "question">): string => {
	const decisions: Record<MetricScorer, string> = {
		judge: `"${question}"`,
		written_by_you: "An AI answers the question that you wrote",
		ready_made: "An AI answers a question that comes with Ragson",
		formula: "Ragson counts it, with no AI",
		small_model: "A small model compares the texts",
	};
	return decisions[scorer];
};

/** Three steps from the texts of one sample answer to its score. */
export function MetricFlow({ metric }: { metric: Metric }) {
	const [sampleId, setSampleId] = useState<SampleAnswerId>("good");
	const { inputs, score } = metric.examples[sampleId];
	const ScorerIcon = SCORER_ICONS[metric.scorer];
	return (
		<section
			className="metric-flow-section"
			aria-labelledby="metric-flow-title"
		>
			<header>
				<h3 id="metric-flow-title">How one answer gets this score</h3>
				<div
					className="segmented segmented-compact"
					role="radiogroup"
					aria-label="Sample answer"
				>
					{SAMPLE_CHOICES.map((choice) => (
						<label key={choice}>
							<input
								type="radio"
								name="metric-sample-answer"
								checked={choice === sampleId}
								onChange={() => setSampleId(choice)}
							/>
							{SAMPLE_ANSWER_LABELS[choice]}
						</label>
					))}
				</div>
			</header>
			<p className="hint">{`Example, not your data. Question: ${SAMPLE_QUESTION}`}</p>
			<ol className="metric-flow" key={`${metric.id}:${sampleId}`}>
				<li>
					<h4>1. It reads</h4>
					<ul>
						{inputs.map((input, position) => (
							<li
								key={input.label}
								style={{ animationDelay: `${position * INPUT_DELAY_MS}ms` }}
							>
								<span>
									<DocumentIcon size={12} aria-hidden="true" />
									{input.label}
								</span>
								<p>{input.text}</p>
							</li>
						))}
					</ul>
				</li>
				<li className="metric-flow-scorer">
					<h4>2. It decides</h4>
					<div>
						<ScorerIcon size={24} aria-hidden="true" />
						<b>{SCORER_NAMES[metric.scorer]}</b>
						<p>{decisionOf(metric)}</p>
					</div>
				</li>
				<li className="metric-flow-score">
					<h4>3. You get</h4>
					{score ? (
						<div>
							<b>{metric.formatValue(score.value)}</b>
							<p>{score.reason}</p>
						</div>
					) : (
						<div>
							<b className="metric-flow-range">0% to 100%</b>
							<p>How sure the AI is of a yes</p>
							<TrialLink metric={metric} />
						</div>
					)}
				</li>
			</ol>
		</section>
	);
}

/** An evaluator has no score to show until a paid trial, which lives on its form. */
function TrialLink({ metric }: { metric: Metric }) {
	const label = (
		<>
			<PlayIcon size={14} aria-hidden="true" />
			{metric.scorer === "written_by_you" ? "Try it" : "Copy it and try it"}
		</>
	);
	return (
		<Button asChild variant="text">
			{metric.scorer === "written_by_you" ? (
				<Link to="/evals/$evaluatorId/edit" params={{ evaluatorId: metric.id }}>
					{label}
				</Link>
			) : (
				<Link to="/evals/new" search={{ copyOf: metric.id }}>
					{label}
				</Link>
			)}
		</Button>
	);
}
