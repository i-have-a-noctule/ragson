import { useNavigate } from "@tanstack/react-router";
import { BackLink } from "@/shared/ui/BackLink";

/** Back from a metric form: the details of the metric that opened it, or the Evals table. */
export function useMetricReturn(metricId: string | null) {
	const navigate = useNavigate();
	return () =>
		void (metricId
			? navigate({ to: "/evals/$metricId", params: { metricId } })
			: navigate({ to: "/evals" }));
}

export function MetricBackLink({ metricId }: { metricId: string | null }) {
	return metricId ? (
		<BackLink to="/evals/$metricId" params={{ metricId }} label="Metric" />
	) : (
		<BackLink to="/evals" label="Evals" />
	);
}
