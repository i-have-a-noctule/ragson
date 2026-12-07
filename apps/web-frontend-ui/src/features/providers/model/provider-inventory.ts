import { z } from "zod";
import type {
	ConnectionSource,
	ProviderConnectionView,
} from "./provider-types";
import { ROLE_TABS } from "./role-tabs";

export const PROVIDER_VIEWS = ["overview", "models"] as const;
export type ProviderView = (typeof PROVIDER_VIEWS)[number];

export const PROVIDER_SECTIONS = ["defaults", "connections"] as const;
export type ProviderSection = (typeof PROVIDER_SECTIONS)[number];

export const isProviderSection = (value: string): value is ProviderSection =>
	PROVIDER_SECTIONS.some((section) => section === value);

export const providersSearchSchema = z.object({
	section: z.enum(PROVIDER_SECTIONS).optional().catch(undefined),
});

export type ProvidersSearch = z.infer<typeof providersSearchSchema>;

/** The connection screen keeps where it was opened from (a role default or a Models tab), so Back returns there. */
export const providerConnectionSearchSchema = providersSearchSchema.extend({
	role: z.enum(ROLE_TABS).optional().catch(undefined),
	view: z.enum(PROVIDER_VIEWS).optional().catch(undefined),
});

export type ProviderConnectionSearch = z.infer<
	typeof providerConnectionSearchSchema
>;

export const READ_ONLY_REASON =
	"Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in web-frontend-ui to make changes.";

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
