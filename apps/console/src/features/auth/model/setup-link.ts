const SETUP_LINK_TOKEN = /#token=([^&\s]+)/;

/** The token that the server puts after the # of the setup link, or null when there is none. */
export function setupTokenFromLink(link: string): string | null {
	return SETUP_LINK_TOKEN.exec(link)?.[1] ?? null;
}
