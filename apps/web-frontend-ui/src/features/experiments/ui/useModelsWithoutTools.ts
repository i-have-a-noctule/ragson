import { useQueries } from "@tanstack/react-query";
import { connectionModelsQueryOptions } from "@/features/providers";
import {
	answersWithSearchTool,
	type ContenderDraft,
	modelKeyOf,
} from "../model/contender-draft";

/** The own models of tool-mode contenders that the model catalog says can not call tools. */
export function useModelsWithoutTools(
	contenders: readonly ContenderDraft[],
): ReadonlySet<string> {
	const connectionIds = [
		...new Set(
			contenders
				.filter(answersWithSearchTool)
				.flatMap((contender) =>
					contender.languageModel
						? [contender.languageModel.connection_id]
						: [],
				),
		),
	];
	return useQueries({
		queries: connectionIds.map((connectionId) =>
			connectionModelsQueryOptions(connectionId, "llm", false),
		),
		combine: (results) =>
			new Set(
				results.flatMap((result, position) =>
					(result.data ?? [])
						.filter((option) => option.supports_tool_calling === false)
						.map((option) =>
							modelKeyOf({
								connection_id: connectionIds[position],
								model: option.model,
							}),
						),
				),
			),
	});
}
