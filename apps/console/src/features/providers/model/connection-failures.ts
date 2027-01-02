import type { ConnectionFailureCause } from "./provider-types";

export interface ConnectionFailureCopy {
	title: string;
	fix: string;
}

/** What each failure cause of a connection test means, and how to fix it. */
export const CONNECTION_FAILURE_COPY: Record<
	ConnectionFailureCause,
	ConnectionFailureCopy
> = {
	key_rejected: {
		title: "The provider rejected the API key",
		fix: "Check that the key is correct, active and made for this endpoint.",
	},
	unknown_model: {
		title: "The provider does not know this model id",
		fix: "Check the spelling of the model id against the provider's model list.",
	},
	wrong_url: {
		title: "The API base URL does not answer this API",
		fix: "Check the API base URL. An OpenAI-compatible URL usually ends in /v1; an Anthropic-compatible URL ends before /v1.",
	},
	unreachable: {
		title: "The server could not reach the endpoint",
		fix: "Check the host and port, and that the endpoint runs and accepts connections from the server.",
	},
	timeout: {
		title: "The endpoint did not answer in time",
		fix: "Try again. If it stays slow, check the load of the endpoint or the network.",
	},
	rate_limited: {
		title: "The provider limited the requests",
		fix: "Wait a moment and try again, or check the quota of the account.",
	},
	sign_in_expired: {
		title: "The ChatGPT sign-in ended",
		fix: "Sign in again with the same account. Nothing that uses this connection changes.",
	},
	plan_limit_reached: {
		title: "Your subscription limit was reached",
		fix: "Wait until the limit resets, or look at the usage of your subscription.",
	},
};
