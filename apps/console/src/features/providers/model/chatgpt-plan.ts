import { z } from "zod";
import type {
	ProviderConnectionView,
	ProviderSelection,
	ProviderType,
} from "./provider-types";

export const CHATGPT_USAGE_URL = "https://chatgpt.com/settings/usage";

const PLAN_TYPE: ProviderType = "chatgpt_plan";

export const isPlanConnection = (
	connection: Pick<ProviderConnectionView, "provider_type">,
) => connection.provider_type === PLAN_TYPE;

export const isPlanSelection = (
	connections: readonly ProviderConnectionView[],
	selection: ProviderSelection | null | undefined,
) =>
	connections.some(
		(connection) =>
			connection.connection_id === selection?.connection_id &&
			isPlanConnection(connection),
	);

export const isSignInExpired = (connection: ProviderConnectionView) =>
	connection.status.checks.some(
		(check) => check.failure_cause === "sign_in_expired",
	);

const SIGN_IN_FAILURES = [
	"declined",
	"failed",
	"plan_usage_missing",
	"wrong_account",
] as const;
export type SignInFailure = (typeof SIGN_IN_FAILURES)[number];

/** The server adds it to the address when OpenAI returns without a session. */
export const signInErrorSchema = z
	.enum(SIGN_IN_FAILURES)
	.optional()
	.catch(undefined);

export const SIGN_IN_FAILURE_TEXTS: Record<SignInFailure, string> = {
	declined: "You did not give Ragson access to your ChatGPT plan.",
	failed: "OpenAI did not finish the sign-in. Try again.",
	plan_usage_missing:
		"The sign-in worked, but it does not include plan usage. Allow it, or use an OpenAI API key.",
	wrong_account:
		"This connection belongs to another ChatGPT account. Sign in with that account.",
};

export const PLAN_PAYS_FOR = [
	"Answers of your contenders",
	"Test set generation",
	"Query enrichment, chunk contexts and entity graphs",
] as const;

export const PLAN_DOES_NOT_COVER = [
	"The judge",
	"Embeddings",
	"Rerank models",
] as const;
