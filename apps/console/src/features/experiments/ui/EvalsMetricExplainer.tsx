import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";
import { BookOpenIcon, PlayIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { explainedTopicOf, isExplainedTopic } from "../model/metric-explainers";
import { MetricExplainerDrawer } from "./MetricExplainerDrawer";
import { MetricScene } from "./MetricScene";

interface EvalsMetricExplainerProps {
	metricId: string;
	explained: string | undefined;
}

/**
 * The animated diagram of a metric, for its details page. A metric written as a prompt plays the scene of
 * a custom metric. `?explain=` opens the full explanation, level 3.
 */
export function EvalsMetricExplainer({
	metricId,
	explained,
}: EvalsMetricExplainerProps) {
	const navigate = useNavigate();
	const topic = isExplainedTopic(metricId) ? metricId : null;
	const show = (explain?: string) =>
		void navigate({
			to: "/evals/$metricId",
			params: { metricId },
			search: { explain },
			replace: true,
			resetScroll: false,
		});
	return (
		<div className="metric-diagram">
			<Section
				icon={PlayIcon}
				title="How it works"
				titleId="metric-diagram-title"
				aside={
					topic && (
						<Button asChild variant="text">
							<Link
								to="/evals/$metricId"
								params={{ metricId }}
								search={{ explain: topic }}
								replace
								resetScroll={false}
							>
								<BookOpenIcon size={14} aria-hidden="true" />
								Full explanation
							</Link>
						</Button>
					)
				}
			>
				<MetricScene
					key={metricId}
					topic={topic}
					title="how this metric gets its score"
				/>
			</Section>
			<MetricExplainerDrawer
				topic={explained === undefined ? null : explainedTopicOf(explained)}
				onTopicChange={show}
				onClose={() => show()}
			/>
		</div>
	);
}
