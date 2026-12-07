/** Mirrors rag_server/application/auth/credential_policy.py, so the form refuses what the server refuses. */
export const PASSWORD_MINIMUM_CHARACTERS = 12;
export const PASSWORD_MAXIMUM_BYTES = 72;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,64}$/;

const utf8 = new TextEncoder();

export function passwordProblem(
	password: string,
	repeated: string,
): string | null {
	if (password.length < PASSWORD_MINIMUM_CHARACTERS)
		return `Use at least ${PASSWORD_MINIMUM_CHARACTERS} characters.`;
	if (utf8.encode(password).length > PASSWORD_MAXIMUM_BYTES)
		return `Use at most ${PASSWORD_MAXIMUM_BYTES} bytes. Accented letters and symbols count as two or more.`;
	if (password !== repeated) return "The two passwords do not match.";
	return null;
}

export function usernameProblem(username: string): string | null {
	return USERNAME_PATTERN.test(username)
		? null
		: "Use 3 to 64 letters, digits, dots, hyphens or underscores.";
}
