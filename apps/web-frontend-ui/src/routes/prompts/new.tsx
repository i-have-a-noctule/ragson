import { createFileRoute } from "@tanstack/react-router";
import {
	PromptFormPage,
	promptFormSearchSchema,
	promptsQueryOptions,
} from "@/features/prompts";

export const Route = createFileRoute("/prompts/new")({
	validateSearch: promptFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(promptsQueryOptions());
	},
	component: NewPromptRoute,
});

function NewPromptRoute() {
	return <PromptFormPage promptId={null} search={Route.useSearch()} />;
}
