import type { Middleware } from "openapi-fetch";

import { isRecord } from "@/shared/lib/records";
import {
	ApiError,
	BackendUnreachableError,
	HTTP_NOT_FOUND,
	HTTP_UNAUTHORIZED,
} from "./errors";

const FIRST_SERVER_ERROR_STATUS = 500;
const UNKNOWN_ROUTE_DETAIL = "Not Found";

export const UNREACHABLE_MESSAGE =
	"Could not reach rag-backend. Check that uvicorn is running and that RAG_API_URL points at it.";
const OUTDATED_BACKEND_MESSAGE =
	"rag-backend does not know this endpoint, so it is probably running older code. Restart it and try again.";

function describeValidationIssue(issue: unknown): string {
	return isRecord(issue) && typeof issue.msg === "string"
		? issue.msg
		: JSON.stringify(issue);
}

export function describeErrorBody(body: unknown): string | null {
	if (!isRecord(body) || !("detail" in body)) return null;
	const { detail } = body;
	if (typeof detail === "string") return detail;
	if (!Array.isArray(detail)) return null;
	return detail.map(describeValidationIssue).join(". ");
}

export function describeFailedResponse(status: number, body: unknown): string {
	const detailMessage = describeErrorBody(body);
	const isUnknownRoute =
		status === HTTP_NOT_FOUND && detailMessage === UNKNOWN_ROUTE_DETAIL;
	if (isUnknownRoute) return OUTDATED_BACKEND_MESSAGE;
	if (detailMessage !== null) return detailMessage;
	const proxyCouldNotReachBackend =
		status >= FIRST_SERVER_ERROR_STATUS && body === null;
	if (proxyCouldNotReachBackend) return UNREACHABLE_MESSAGE;
	return `The backend answered with status ${status}.`;
}

export const apiErrorMiddleware: Middleware = {
	async onResponse({ response }) {
		if (response.ok) return undefined;
		const body: unknown = await response
			.clone()
			.json()
			.catch(() => null);
		throw new ApiError(
			describeFailedResponse(response.status, body),
			response.status,
		);
	},
	onError() {
		return new BackendUnreachableError(UNREACHABLE_MESSAGE);
	},
};

export const messageOf = (error: unknown, fallback: string) =>
	error instanceof ApiError ? error.message : fallback;

export const isNotFound = (error: unknown) =>
	error instanceof ApiError && error.status === HTTP_NOT_FOUND;

export const isUnauthorized = (error: unknown) =>
	error instanceof ApiError && error.status === HTTP_UNAUTHORIZED;

const HTTP_CLIENT_ERROR_MINIMUM = 400;
const HTTP_SERVER_ERROR_MINIMUM = 500;
const RETRYABLE_CLIENT_STATUSES: ReadonlySet<number> = new Set([408, 429]);

export function isRetryable(error: unknown): boolean {
	if (!(error instanceof ApiError)) return true;
	const isClientError =
		error.status >= HTTP_CLIENT_ERROR_MINIMUM &&
		error.status < HTTP_SERVER_ERROR_MINIMUM;
	return !isClientError || RETRYABLE_CLIENT_STATUSES.has(error.status);
}
