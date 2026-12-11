import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type { PromptWrite } from "../model/prompt-types";
import { promptKeys } from "./prompt-queries";

function useInvalidatePrompts() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: promptKeys.all });
}

const promptPath = (promptId: string) => ({
	params: { path: { prompt_id: promptId } },
});

export function useCreatePrompt() {
	const invalidatePrompts = useInvalidatePrompts();
	return useMutation({
		mutationFn: async (write: PromptWrite) =>
			dataOf(await api.POST("/prompts", { body: write })),
		onSuccess: invalidatePrompts,
	});
}

export function useUpdatePrompt(promptId: string) {
	const invalidatePrompts = useInvalidatePrompts();
	return useMutation({
		mutationFn: async (write: PromptWrite) =>
			dataOf(
				await api.PUT("/prompts/{prompt_id}", {
					...promptPath(promptId),
					body: write,
				}),
			),
		onSuccess: invalidatePrompts,
	});
}

export function useDeletePrompts() {
	const invalidatePrompts = useInvalidatePrompts();
	return useMutation({
		mutationFn: async (promptIds: string[]) =>
			dataOf(
				await api.POST("/prompts/batch-delete", {
					body: { prompt_ids: promptIds },
				}),
			),
		onSettled: invalidatePrompts,
	});
}
