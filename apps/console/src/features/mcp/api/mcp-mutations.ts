import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api/client";
import { mcpKeys } from "./mcp-queries";

export function useSkipAgentStep() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async () => {
			await api.POST("/mcp/agent-step/skip");
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: mcpKeys.all }),
	});
}
