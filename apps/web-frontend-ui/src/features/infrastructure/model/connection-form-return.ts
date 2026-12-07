import { z } from "zod";
import {
	type InfrastructureConnectionSearch,
	infrastructureConnectionSearchSchema,
} from "./infrastructure-inventory";
import type { InfrastructureKind } from "./infrastructure-types";

/** The add and edit screens remember the screen that opened them, so Back and Save return there. */
export const storeConnectionFormSearchSchema =
	infrastructureConnectionSearchSchema.extend({
		from: z.enum(["chooser", "details"]).optional().catch(undefined),
	});

export type StoreConnectionFormSearch = z.infer<
	typeof storeConnectionFormSearchSchema
>;

export type StoreConnectionFormReturn =
	| {
			screen: "details";
			connectionId: string;
			search: InfrastructureConnectionSearch;
	  }
	| { screen: "chooser"; kind: InfrastructureKind }
	| { screen: "section" };

/** On the add screen `kind` preselects the kind; from the details screen it is the chooser the details came from. */
export function storeConnectionFormReturn(
	search: StoreConnectionFormSearch,
	connectionId: string | null,
): StoreConnectionFormReturn {
	if (search.from === "details" && connectionId)
		return {
			screen: "details",
			connectionId,
			search: { kind: search.kind },
		};
	if (search.from === "chooser" && search.kind)
		return { screen: "chooser", kind: search.kind };
	return { screen: "section" };
}
