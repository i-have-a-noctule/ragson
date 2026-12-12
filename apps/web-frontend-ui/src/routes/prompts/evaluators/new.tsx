import { createFileRoute } from "@tanstack/react-router";
import {
	EvaluatorFormPage,
	evaluatorFormSearchSchema,
	evaluatorsQueryOptions,
} from "@/features/evaluators";

export const Route = createFileRoute("/prompts/evaluators/new")({
	validateSearch: evaluatorFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
	},
	component: NewEvaluatorRoute,
});

function NewEvaluatorRoute() {
	return <EvaluatorFormPage evaluatorId={null} search={Route.useSearch()} />;
}
