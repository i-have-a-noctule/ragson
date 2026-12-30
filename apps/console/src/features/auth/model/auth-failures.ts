import { ApiError, HTTP_UNAUTHORIZED } from "@/shared/api/errors";

const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;

export interface AuthFailure {
	title: string;
	detail: string;
}

function statusOf(error: unknown): number | null {
	return error instanceof ApiError ? error.status : null;
}

function serverFailure(error: unknown, title: string): AuthFailure {
	return {
		title,
		detail:
			error instanceof ApiError
				? error.message
				: "Check that Ragson is running and try again.",
	};
}

export function signInFailure(error: unknown): AuthFailure {
	switch (statusOf(error)) {
		case HTTP_UNAUTHORIZED:
			return {
				title: "Wrong username or password",
				detail: "Check both fields and try again.",
			};
		case HTTP_CONFLICT:
			return {
				title: "No admin exists yet",
				detail: "Reload the page to open the setup screen.",
			};
		default:
			return serverFailure(error, "The sign-in failed");
	}
}

/** The server answers 403 only when the token of the setup link is wrong or from before a restart. */
export function isRejectedSetupLink(error: unknown): boolean {
	return statusOf(error) === HTTP_FORBIDDEN;
}

export function setupFailure(error: unknown): AuthFailure {
	switch (statusOf(error)) {
		case HTTP_FORBIDDEN:
			return {
				title: "This setup link no longer works",
				detail:
					"Open the newest setup link. Each restart of Ragson prints a new one.",
			};
		case HTTP_CONFLICT:
			return {
				title: "The admin account already exists",
				detail: "Reload the page and sign in.",
			};
		default:
			return serverFailure(error, "The admin account was not created");
	}
}

export function passwordChangeFailure(error: unknown): AuthFailure {
	return statusOf(error) === HTTP_FORBIDDEN
		? {
				title: "Wrong current password",
				detail: "Enter the password you signed in with.",
			}
		: serverFailure(error, "The password did not change");
}
