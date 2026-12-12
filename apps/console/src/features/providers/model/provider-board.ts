import { isProblemState } from "@/shared/lib/connection-status";
import { ROLE_LABELS } from "./provider-roles";
import type {
	ConnectionState,
	ModelVerification,
	ProviderConnectionView,
} from "./provider-types";

const HEALTH_ORDER: ConnectionState[] = [
	"ok",
	"degraded",
	"failing",
	"unsupported",
	"locked",
	"unverified",
];

export interface HealthCount {
	state: ConnectionState;
	count: number;
}

export function connectionHealth(
	connections: readonly ProviderConnectionView[],
): HealthCount[] {
	return HEALTH_ORDER.map((state) => ({
		state,
		count: connections.filter((connection) => connection.status.state === state)
			.length,
	})).filter((health) => health.count > 0);
}

export function connectionUsage(connection: ProviderConnectionView): string {
	if (connection.default_for_roles.length === 0) return "No default role";
	return `Default for ${connection.default_for_roles
		.map((role) => ROLE_LABELS[role])
		.join(", ")}`;
}

const attentionRank = (connection: ProviderConnectionView) => {
	if (isProblemState(connection.status.state)) return 0;
	if (connection.default_for_roles.length > 0) return 1;
	return 2;
};

// Problems first, then the connections that serve a role, then the rest by name.
export const orderedConnections = (
	connections: readonly ProviderConnectionView[],
) =>
	[...connections].sort(
		(first, second) =>
			attentionRank(first) - attentionRank(second) ||
			first.display_name.localeCompare(second.display_name),
	);

export const problemConnectionCount = (
	connections: readonly ProviderConnectionView[],
) =>
	connections.filter((connection) => isProblemState(connection.status.state))
		.length;

export interface VerificationTag {
	label: string;
	tone: "warn" | "alert";
	reason: string;
}

export function verificationTag(
	verification: ModelVerification | undefined,
): VerificationTag | null {
	if (verification?.status === "unverified")
		return {
			label: "Not verified",
			tone: "warn",
			reason: verification.reason ?? "The model id could not be checked.",
		};
	if (verification?.status === "not_found")
		return {
			label: "Not found",
			tone: "alert",
			reason: verification.reason ?? "The provider does not list this model.",
		};
	return null;
}
