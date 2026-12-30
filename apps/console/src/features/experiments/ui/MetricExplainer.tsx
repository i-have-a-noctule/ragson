import { useId } from "react";
import { BookOpenIcon, GaugeIcon } from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import { Section } from "@/shared/ui/Section";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	EXPLAINED_TOPIC_GROUPS,
	type ExplainedTopic,
	explainedTopicOf,
	labelOfTopic,
	METRIC_EXPLAINERS,
} from "../model/metric-explainers";
import { MetricScene } from "./MetricScene";

function TopicPicker({
	topic,
	onTopicChange,
}: {
	topic: ExplainedTopic;
	onTopicChange: (topic: ExplainedTopic) => void;
}) {
	const pickerId = useId();
	return (
		<span className="metric-explainer-picker">
			<Label htmlFor={pickerId} icon={GaugeIcon}>
				Metric
			</Label>
			<Select
				value={topic}
				onValueChange={(nextTopic) =>
					onTopicChange(explainedTopicOf(nextTopic))
				}
			>
				<SelectTrigger id={pickerId}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{EXPLAINED_TOPIC_GROUPS.map((group) => (
						<SelectGroup key={group.id}>
							<SelectLabel>{group.label}</SelectLabel>
							{group.topics.map((groupTopic) => (
								<SelectItem key={groupTopic} value={groupTopic}>
									{labelOfTopic(groupTopic)}
								</SelectItem>
							))}
						</SelectGroup>
					))}
				</SelectContent>
			</Select>
		</span>
	);
}

function CaveatColumns({ topic }: { topic: ExplainedTopic }) {
	const explainer = METRIC_EXPLAINERS[topic];
	const goodForId = useId();
	const watchOutId = useId();
	return (
		<div className="explainer-columns">
			<section className="explainer-section" aria-labelledby={goodForId}>
				<h3 className="explainer-section-title" id={goodForId}>
					Good for
				</h3>
				<ul className="explainer-caveats">
					{explainer.goodFor.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</section>
			<section className="explainer-section" aria-labelledby={watchOutId}>
				<h3 className="explainer-section-title" id={watchOutId}>
					Watch out for
				</h3>
				<ul className="explainer-caveats">
					{explainer.watchOutFor.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</section>
		</div>
	);
}

interface MetricExplainerProps {
	topic: ExplainedTopic;
	/** Shows the metric picker; leave it out where a list beside the explainer picks the metric. */
	onTopicChange?: (topic: ExplainedTopic) => void;
}

/** How one metric, or the winner pick, works: its scene, then the copy. */
export function MetricExplainer({
	topic,
	onTopicChange,
}: MetricExplainerProps) {
	const explainer = METRIC_EXPLAINERS[topic];
	const howItWorksId = useId();
	return (
		<div className="metric-explainer">
			{onTopicChange && (
				<TopicPicker topic={topic} onTopicChange={onTopicChange} />
			)}
			<p className="explainer-summary">
				{explainer.summary}
				{explainer.needsTestset && (
					<>
						{" "}
						<span className="tag">Needs a test set</span>
					</>
				)}
			</p>
			<MetricScene
				topic={topic}
				title={`how ${labelOfTopic(topic)} is measured`}
			/>
			<Section icon={BookOpenIcon} title="How it works" titleId={howItWorksId}>
				<div className="metric-explainer-body">
					{explainer.howItWorks.map((sentence) => (
						<p key={sentence}>{sentence}</p>
					))}
					<p className="metric-explainer-formula mc-mono">
						{explainer.formula}
					</p>
					<p>
						<strong>Example.</strong> {explainer.example}
					</p>
				</div>
			</Section>
			<CaveatColumns topic={topic} />
		</div>
	);
}
