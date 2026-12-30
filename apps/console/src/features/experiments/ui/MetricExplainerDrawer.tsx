import { Dialog as DialogPrimitive } from "radix-ui";
import { EvaluatorPrompt, type StoredEvaluator } from "@/features/evaluators";
import { Button } from "@/shared/ui/button";
import { ScaleIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import type { ExplainedTopic } from "../model/metric-explainers";
import { MetricExplainer } from "./MetricExplainer";
import { MetricScene } from "./MetricScene";

export const METRIC_EXPLAINER_TITLE = "How metrics work";

/** A custom metric of the experiment; its evaluator is missing when the experiment did not store it. */
export interface ExplainedCustomMetric {
	label: string;
	evaluator: StoredEvaluator | undefined;
}

interface MetricExplainerDrawerProps {
	/** The metric on show; null closes the drawer unless a custom metric is on show. */
	topic: ExplainedTopic | null;
	customMetric?: ExplainedCustomMetric | null;
	onTopicChange: (topic: ExplainedTopic) => void;
	onClose: () => void;
}

/** Level 3: teaches one metric or the winner pick. It changes nothing, so Close is its only action. */
export function MetricExplainerDrawer({
	topic,
	customMetric = null,
	onTopicChange,
	onClose,
}: MetricExplainerDrawerProps) {
	return (
		<SideDrawer
			isOpen={topic !== null || customMetric !== null}
			isWide
			title={METRIC_EXPLAINER_TITLE}
			description="What each score measures, how it is computed and when to trust it."
			onClose={onClose}
		>
			{customMetric && <CustomMetricExplainer customMetric={customMetric} />}
			{!customMetric && topic && (
				<MetricExplainer topic={topic} onTopicChange={onTopicChange} />
			)}
			{(customMetric || topic) && (
				<div className="drawer-actions">
					<Button asChild variant="quiet">
						<DialogPrimitive.Close>Close</DialogPrimitive.Close>
					</Button>
				</div>
			)}
		</SideDrawer>
	);
}

function CustomMetricExplainer({
	customMetric: { label, evaluator },
}: {
	customMetric: ExplainedCustomMetric;
}) {
	if (!evaluator)
		return (
			<Section icon={ScaleIcon} title={label} titleId="custom-metric-title">
				<p className="hint">
					This experiment did not store this metric, so its prompt is not known.
				</p>
			</Section>
		);
	return (
		<div className="section-stack">
			<MetricScene topic={null} title="how your own metric is measured" />
			<Section
				icon={ScaleIcon}
				title={evaluator.name}
				titleId="custom-metric-title"
				aside={
					<span className="mc-sub mc-mono">{`Version ${evaluator.version}`}</span>
				}
			>
				<p className="hint">
					A custom metric. The decision model reads this prompt with the values
					of each case, and the score is the probability that the answer passes.
					It is evidence next to Correct and never picks the winner.
				</p>
			</Section>
			<EvaluatorPrompt evaluator={evaluator} />
		</div>
	);
}
