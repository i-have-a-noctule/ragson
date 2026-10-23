import { z } from "zod";
import type {
	ConnectionSource,
	ProviderConnectionView,
} from "./provider-types";
import { ROLE_TABS, type RoleTab } from "./role-tabs";

export const PROVIDER_VIEWS = ["overview", "models"] as const;
export type ProviderView = (typeof PROVIDER_VIEWS)[number];

export const providersSearchSchema = z.object({
	tab: z.enum(ROLE_TABS).optional().catch(undefined),
	connection: z.string().optional(),
	view: z.enum(PROVIDER_VIEWS).optional().catch(undefined),
});

export type ProvidersSearch = z.infer<typeof providersSearchSchema>;

export const SOURCE_LABELS: Record<ConnectionSource, string> = {
	environment: "From environment",
	user: "Added here",
	builtin: "Built in",
};

export const findConnection = (
	connections: ProviderConnectionView[],
	connectionId: string | undefined,
) =>
	connections.find((connection) => connection.connection_id === connectionId) ??
	null;

export const activeProviderTab = (search: ProvidersSearch): RoleTab =>
	search.tab ?? "llm";
