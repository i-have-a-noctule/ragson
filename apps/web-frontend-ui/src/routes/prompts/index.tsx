import { createFileRoute } from "@tanstack/react-router";
import { EvaluatorsTab, evaluatorsQueryOptions } from "@/features/evaluators";
import {
	PromptsPage,
	promptsQueryOptions,
	promptsSearchSchema,
} from "@/features/prompts";

export const Route = createFileRoute("/prompts/")({
	validateSearch: promptsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(promptsQueryOptions());
		void queryClient.prefetchQuery(evaluatorsQueryOptions());
	},
	component: PromptsRoute,
});

function PromptsRoute() {
	return (
		<PromptsPage search={Route.useSearch()} evaluators={<EvaluatorsTab />} />
	);
}
