import { LOCAL_CONNECTION_ID } from "./provider-roles";
import type { LocalModelInfo, ProviderSelection } from "./provider-types";

/** Late chunking averages token vectors, which only some local models give in a useful form. */
export const supportsLateChunking = (
	embedding: ProviderSelection,
	localModels: readonly LocalModelInfo[],
): boolean =>
	embedding.connection_id === LOCAL_CONNECTION_ID &&
	localModels.some(
		(model) =>
			model.model_id === embedding.model && model.supports_late_chunking,
	);
