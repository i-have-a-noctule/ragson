import { useState } from "react";
import { DocumentIcon } from "@/shared/ui/icons";
import {
	type Metric,
	type MetricMeasurement,
	SCORER_NAMES,
} from "../model/metrics";
import {
	SAMPLE_ANSWER_LABELS,
	SAMPLE_QUESTION,
	type SampleAnswerId,
} from "../model/sample-answers";
import { SCORER_ICONS } from "./metric-scorer-icons";

const SAMPLE_CHOICES: readonly SampleAnswerId[] = ["good", "weak"];
const INPUT_DELAY_MS = 110;

interface MetricFlowProps {
	metric: Metric;
	measurement: MetricMeasurement;
}

/** How a metric without a prompt works: three steps from a sample answer to its score, then what the score means. */
export function MetricFlow({ metric, measurement }: MetricFlowProps) {
	const [sampleId, setSampleId] = useState<SampleAnswerId>("good");
	const { inputs, score } = measurement.examples[sampleId];
	const isHigherBetter = metric.better === "higher";
	const ScorerIcon = SCORER_ICONS[metric.scorer];
	return (
		<>
			<section
				className="metric-flow-section"
				aria-labelledby="metric-flow-title"
			>
				<header>
					<h2 id="metric-flow-title">How one answer gets this score</h2>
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
				<ol className="metric-flow" key={sampleId}>
					<li>
						<h3>1. It reads</h3>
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
						<h3>2. It decides</h3>
						<div>
							<ScorerIcon size={24} aria-hidden="true" />
							<b>{SCORER_NAMES[metric.scorer]}</b>
							<p>
								{metric.scorer === "small_model"
									? "A small model compares the texts"
									: "Ragson counts it, with no AI"}
							</p>
						</div>
					</li>
					<li className="metric-flow-score">
						<h3>3. You get</h3>
						<div>
							<b>{measurement.formatValue(score.value)}</b>
							<p>{score.reason}</p>
						</div>
					</li>
				</ol>
			</section>
			<div className="metric-meanings">
				<section>
					<h2>{isHigherBetter ? "A low score means" : "A high score means"}</h2>
					<p>{metric.badMeaning}</p>
				</section>
				<section>
					<h2>{isHigherBetter ? "A high score means" : "A low score means"}</h2>
					<p>{measurement.goodMeaning}</p>
				</section>
			</div>
		</>
	);
}
