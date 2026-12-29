import { createFileRoute } from "@tanstack/react-router";
import {
	EvaluatorFormPage,
	evaluatorFormSearchSchema,
	evaluatorQueryOptions,
	evaluatorsQueryOptions,
	isJudgeCriterion,
	JudgeCriterionFormPage,
	judgePromptsQueryOptions,
} from "@/features/evaluators";

export const Route = createFileRoute("/evals/$metricId/edit")({
	validateSearch: evaluatorFormSearchSchema,
	loader: ({ context: { queryClient }, params: { metricId } }) => {
		if (isJudgeCriterion(metricId)) {
			void queryClient.prefetchQuery(judgePromptsQueryOptions());
			return;
		}
		void queryClient.prefetchQuery(evaluatorQueryOptions(metricId));
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
	},
	component: EditMetricRoute,
});

function EditMetricRoute() {
	const { metricId } = Route.useParams();
	const search = Route.useSearch();
	return isJudgeCriterion(metricId) ? (
		<JudgeCriterionFormPage criterion={metricId} search={search} />
	) : (
		<EvaluatorFormPage key={metricId} evaluatorId={metricId} search={search} />
	);
}
