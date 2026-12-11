import { createFileRoute } from "@tanstack/react-router";
import {
	PromptFormPage,
	promptFormSearchSchema,
	promptQueryOptions,
	promptsQueryOptions,
} from "@/features/prompts";

export const Route = createFileRoute("/prompts/$promptId/edit")({
	validateSearch: promptFormSearchSchema,
	loader: ({ context: { queryClient }, params: { promptId } }) => {
		void queryClient.prefetchQuery(promptQueryOptions(promptId));
		void queryClient.prefetchQuery(promptsQueryOptions());
	},
	component: EditPromptRoute,
});

function EditPromptRoute() {
	const { promptId } = Route.useParams();
	return (
		<PromptFormPage
			key={promptId}
			promptId={promptId}
			search={Route.useSearch()}
		/>
	);
}
