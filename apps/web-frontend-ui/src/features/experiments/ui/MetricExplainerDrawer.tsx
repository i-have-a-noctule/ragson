import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/shared/ui/button";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import type { ExplainedTopic } from "../model/metric-explainers";
import { MetricExplainer } from "./MetricExplainer";

export const METRIC_EXPLAINER_TITLE = "How metrics work";

interface MetricExplainerDrawerProps {
	/** The metric on show; null closes the drawer. */
	topic: ExplainedTopic | null;
	onTopicChange: (topic: ExplainedTopic) => void;
	onClose: () => void;
}

/** Level 3: teaches one metric or the winner pick. It changes nothing, so Close is its only action. */
export function MetricExplainerDrawer({
	topic,
	onTopicChange,
	onClose,
}: MetricExplainerDrawerProps) {
	return (
		<SideDrawer
			isOpen={topic !== null}
			isWide
			title={METRIC_EXPLAINER_TITLE}
			description="What each score measures, how it is computed and when to trust it."
			onClose={onClose}
		>
			{topic && (
				<>
					<MetricExplainer topic={topic} onTopicChange={onTopicChange} />
					<p>
						<Button asChild variant="text">
							<Link to="/strategies" search={{ tab: "metrics", metric: topic }}>
								<BookOpen size={14} aria-hidden="true" />
								Browse every metric
								<ArrowRight size={14} aria-hidden="true" />
							</Link>
						</Button>
					</p>
					<div className="drawer-actions">
						<Button asChild variant="quiet">
							<DialogPrimitive.Close>Close</DialogPrimitive.Close>
						</Button>
					</div>
				</>
			)}
		</SideDrawer>
	);
}
