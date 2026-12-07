const UNKNOWN_ACCOUNT_INITIAL = "?";

export function accountInitial(username: string): string {
	const firstCharacter = Array.from(username.trim())[0];
	return firstCharacter
		? firstCharacter.toUpperCase()
		: UNKNOWN_ACCOUNT_INITIAL;
}
