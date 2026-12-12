import { isStandaloneAuthPath, signInUrlFor } from "../model/auth-redirect";

/** A full reload, so the query cache of the old session starts empty. */
export function redirectToSignIn() {
	const { pathname, search, hash } = window.location;
	if (isStandaloneAuthPath(pathname)) return;
	window.location.assign(signInUrlFor(`${pathname}${search}${hash}`));
}
