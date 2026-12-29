/**
 * The page that opens after a sign-in.
 *
 * Catches:
 * - a sign-in link that sends the user to another site
 * - a strange address that breaks the sign-in screen
 * - a sign-in that returns to the sign-in screen
 * - a sign-in that forgets the page, the tab or the filter that the user wanted
 */
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { safeRedirectPath } from "./auth-redirect";

const CONSOLE = "https://ragson.example";
const address = fc.oneof(
	fc.string(),
	fc.webUrl(),
	fc
		.array(
			fc.constantFrom(
				"/",
				"\\",
				"\t",
				".",
				"..",
				":",
				"@",
				"[",
				"evil.example",
			),
		)
		.map((parts) => `/${parts.join("")}`),
);

test("every address opens a page of this console", async () => {
	await fc.assert(
		fc.property(address, (value) => {
			const opened = new URL(safeRedirectPath(value), `${CONSOLE}/sign-in`);

			expect(opened.origin).toBe(CONSOLE);
			expect(["/sign-in", "/setup"]).not.toContain(opened.pathname);
		}),
	);
});

test.each([
	[
		"/testsets?knowledgeBase=refunds#top",
		"/testsets?knowledgeBase=refunds#top",
	],
	["/experiments/run-1?view=details", "/experiments/run-1?view=details"],
	["/sign-in", "/experiments"],
	["//evil.example/experiments", "/experiments"],
	["https://evil.example", "/experiments"],
	["//", "/experiments"],
	["/.//evil.example", "/experiments"],
	[undefined, "/experiments"],
])("%s opens %s", (value, opened) => {
	expect(safeRedirectPath(value)).toBe(opened);
});
