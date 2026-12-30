export const ADMIN_SESSION = ".auth/admin.json";
export const ADMIN = {
	username: "admin",
	password: "correct horse battery staple",
};

/** `scripts/e2e.sh` sets each one from the stack that it starts. */
export function requiredVariable(name: string): string {
	const value = process.env[name];
	if (!value)
		throw new Error(`${name} is not set: run the tests with make test-e2e`);
	return value;
}
