import { createFileRoute } from "@tanstack/react-router";
import {
	evaluatorFormSearchSchema,
	JudgeCriterionFormPage,
	judgePromptsQueryOptions,
} from "@/features/evaluators";

export const Route = createFileRoute("/evals/judge/$criterion/edit")({
	validateSearch: evaluatorFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(judgePromptsQueryOptions());
	},
	component: JudgeCriterionRoute,
});

function JudgeCriterionRoute() {
	const { criterion } = Route.useParams();
	return (
		<JudgeCriterionFormPage criterion={criterion} search={Route.useSearch()} />
	);
}
