import { useNavigate } from "@tanstack/react-router";
import { explainedTopicOf } from "../model/metric-explainers";
import { MetricExplainerDrawer } from "./MetricExplainerDrawer";

interface EvalsMetricExplainerProps {
	metric: string | undefined;
	explained: string | undefined;
}

/** Level 3 on Evals: the full explanation of the metric named by `?explain=`. */
export function EvalsMetricExplainer({
	metric,
	explained,
}: EvalsMetricExplainerProps) {
	const navigate = useNavigate();
	const show = (search: { metric?: string; explain?: string }) =>
		void navigate({
			to: "/evals",
			search,
			replace: true,
			resetScroll: false,
		});
	return (
		<MetricExplainerDrawer
			topic={explained === undefined ? null : explainedTopicOf(explained)}
			onTopicChange={(topic) => show({ metric, explain: topic })}
			onClose={() => show({ metric: metric ?? explained })}
		/>
	);
}
