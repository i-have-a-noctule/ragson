const SETUP_LINK_TOKEN = /#token=([^&\s]+)/;
const SETUP_TOKEN_KEY = "ragson.setup-token";

/** The token that the server puts after the # of the setup link, or null when there is none. */
export function setupTokenFromLink(link: string): string | null {
	return SETUP_LINK_TOKEN.exec(link)?.[1] ?? null;
}

/** Kept for this tab only, so a reload of the setup screen does not lose the opened link. */
export const openedSetupToken = {
	read: () => sessionStorage.getItem(SETUP_TOKEN_KEY),
	save: (token: string) => sessionStorage.setItem(SETUP_TOKEN_KEY, token),
	clear: () => sessionStorage.removeItem(SETUP_TOKEN_KEY),
};
