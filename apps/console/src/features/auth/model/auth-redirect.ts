import type { AuthSession } from "./auth-types";

export const SETUP_PATH = "/setup";
export const SIGN_IN_PATH = "/sign-in";
export const SIGNED_IN_HOME = "/experiments";
export const WELCOME_PATH = "/welcome";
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

/** The welcome screen needs a session, unlike the standalone screens, but it shows no shell either. */
export function rendersWithoutShell(pathname: string): boolean {
	return isStandaloneAuthPath(pathname) || pathname === WELCOME_PATH;
}

/**
 * The browser's own URL parser decides, so "//host", "/\host" and "/<tab>/host" count as other
 * sites. The normalized path is checked too: "/.//host" normalizes to "//host", another site.
 */
const SAME_SITE_BASE = new URL("http://ragson.invalid");

function staysOnThisSite(path: string): boolean {
	return (
		URL.canParse(path, SAME_SITE_BASE) &&
		new URL(path, SAME_SITE_BASE).origin === SAME_SITE_BASE.origin
	);
}

export function safeRedirectPath(value: string | undefined): string {
	if (value === undefined || !value.startsWith("/")) return SIGNED_IN_HOME;
	if (!staysOnThisSite(value)) return SIGNED_IN_HOME;
	const target = new URL(value, SAME_SITE_BASE);
	const normalizedPath = `${target.pathname}${target.search}${target.hash}`;
	const isSafe =
		staysOnThisSite(normalizedPath) &&
		!target.pathname.startsWith("//") &&
		!isStandaloneAuthPath(target.pathname);
	return isSafe ? normalizedPath : SIGNED_IN_HOME;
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
