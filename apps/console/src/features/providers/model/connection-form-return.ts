import { z } from "zod";
import { signInErrorSchema } from "./chatgpt-plan";
import {
	type ProviderConnectionSearch,
	type ProvidersSearch,
	providerConnectionSearchSchema,
} from "./provider-inventory";
import type { RoleTab } from "./role-tabs";

/** The add and edit screens remember the screen that opened them, so Back and Save return there. */
export const connectionFormSearchSchema = providerConnectionSearchSchema
	.pick({ section: true, role: true })
	.extend({
		providerType: z.string().optional().catch(undefined),
		from: z.enum(["details"]).optional().catch(undefined),
		/** The connection that a sign-in on the site of its provider created. */
		connectionId: z.string().optional().catch(undefined),
		signInError: signInErrorSchema,
	});

export type ConnectionFormSearch = z.infer<typeof connectionFormSearchSchema>;

export type ConnectionFormReturn =
	| {
			screen: "details";
			connectionId: string;
			search: ProviderConnectionSearch;
	  }
	| { screen: "role"; role: RoleTab }
	| { screen: "section"; search: ProvidersSearch };

export function connectionFormReturn(
	search: ConnectionFormSearch,
	connectionId: string | null,
): ConnectionFormReturn {
	if (search.from === "details" && connectionId)
		return {
			screen: "details",
			connectionId,
			search: { section: search.section, role: search.role },
		};
	if (search.role) return { screen: "role", role: search.role };
	return { screen: "section", search: { section: search.section } };
}
