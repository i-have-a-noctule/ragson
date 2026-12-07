import type { AuthSession } from "./auth-types";

export const SETUP_PATH = "/setup";
export const SIGN_IN_PATH = "/sign-in";
export const SIGNED_IN_HOME = "/experiments";
export const STANDALONE_AUTH_PATHS: readonly string[] = [
	SETUP_PATH,
	SIGN_IN_PATH,
];

export type RedirectTarget =
	| { to: typeof SETUP_PATH }
	| { to: typeof SIGN_IN_PATH; search?: { redirect: string } }
	| { to: typeof SIGNED_IN_HOME };

interface CurrentLocation {
	pathname: string;
	href: string;
}

export function isStandaloneAuthPath(pathname: string): boolean {
	return STANDALONE_AUTH_PATHS.includes(pathname);
}

/** Only a path on this site: "//host" and "/\host" are other sites to a browser. */
export function safeRedirectPath(value: string | undefined): string {
	if (value === undefined) return SIGNED_IN_HOME;
	const isLocalPath =
		value.startsWith("/") &&
		!value.startsWith("//") &&
		!value.startsWith("/\\");
	if (!isLocalPath) return SIGNED_IN_HOME;
	const pathname = value.split(/[?#]/, 1)[0] ?? "";
	return isStandaloneAuthPath(pathname) ? SIGNED_IN_HOME : value;
}

export function authRedirectFor(
	session: AuthSession,
	location: CurrentLocation,
): RedirectTarget | null {
	const isOnSetup = location.pathname === SETUP_PATH;
	if (session.setup_required) return isOnSetup ? null : { to: SETUP_PATH };
	if (isOnSetup)
		return session.signed_in ? { to: SIGNED_IN_HOME } : { to: SIGN_IN_PATH };
	const isOnStandalonePath = isStandaloneAuthPath(location.pathname);
	if (!session.signed_in)
		return isOnStandalonePath
			? null
			: { to: SIGN_IN_PATH, search: { redirect: location.href } };
	return location.pathname === SIGN_IN_PATH ? { to: SIGNED_IN_HOME } : null;
}

export function signInUrlFor(currentPath: string): string {
	const search = new URLSearchParams({ redirect: currentPath });
	return `${SIGN_IN_PATH}?${search.toString()}`;
}
