/** A mutation with this meta shows its own 401 (a wrong password) instead of reloading at the sign-in screen. */
export const OWNS_UNAUTHORIZED = { ownsUnauthorized: true } as const;

export function ownsUnauthorized(meta: Record<string, unknown> | undefined) {
	return meta?.ownsUnauthorized === true;
}
