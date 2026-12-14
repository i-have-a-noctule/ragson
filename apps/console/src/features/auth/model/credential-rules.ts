/** Mirrors ragson_server/application/auth/credential_policy.py, so the form refuses what the server refuses. */
const PASSWORD_MINIMUM_CHARACTERS = 12;
const PASSWORD_MAXIMUM_BYTES = 72;
const USERNAME_MINIMUM_CHARACTERS = 3;
const USERNAME_MAXIMUM_CHARACTERS = 64;
const USERNAME_PATTERN = new RegExp(
	`^[A-Za-z0-9._-]{${USERNAME_MINIMUM_CHARACTERS},${USERNAME_MAXIMUM_CHARACTERS}}$`,
);

export const PASSWORD_HINT = `${PASSWORD_MINIMUM_CHARACTERS} to ${PASSWORD_MAXIMUM_BYTES} characters.`;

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
		: `Use ${USERNAME_MINIMUM_CHARACTERS} to ${USERNAME_MAXIMUM_CHARACTERS} letters, digits, dots, hyphens or underscores.`;
}
