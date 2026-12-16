import { describe, expect, it } from "vitest";

import {
	authRedirectFor,
	isStandaloneAuthPath,
	rendersWithoutShell,
	SIGNED_IN_HOME,
	safeRedirectPath,
	signInUrlFor,
} from "./auth-redirect";

const REMEMBER_DEVICE_DAYS = 7;
const setupRequired = {
	setup_required: true,
	signed_in: false,
	username: null,
	remember_device_days: REMEMBER_DEVICE_DAYS,
};
const signedOut = {
	setup_required: false,
	signed_in: false,
	username: null,
	remember_device_days: REMEMBER_DEVICE_DAYS,
};
const signedIn = {
	setup_required: false,
	signed_in: true,
	username: "bryan",
	remember_device_days: REMEMBER_DEVICE_DAYS,
};

function at(pathname: string, search = "") {
	return { pathname, href: `${pathname}${search}` };
}

describe("authRedirectFor", () => {
	it("sends every screen to setup until the admin exists", () => {
		expect(authRedirectFor(setupRequired, at("/testsets"))).toEqual({
			to: "/setup",
		});
		expect(authRedirectFor(setupRequired, at("/sign-in"))).toEqual({
			to: "/setup",
		});
		expect(authRedirectFor(setupRequired, at("/setup"))).toBeNull();
	});

	it("closes setup once the admin exists", () => {
		expect(authRedirectFor(signedOut, at("/setup"))).toEqual({
			to: "/sign-in",
		});
		expect(authRedirectFor(signedIn, at("/setup"))).toEqual({
			to: SIGNED_IN_HOME,
		});
	});

	it("asks for a session on the welcome screen, which has no shell", () => {
		expect(authRedirectFor(signedIn, at("/welcome"))).toBeNull();
		expect(authRedirectFor(signedOut, at("/welcome"))).toEqual({
			to: "/sign-in",
			search: { redirect: "/welcome" },
		});
		expect(rendersWithoutShell("/welcome")).toBe(true);
		expect(rendersWithoutShell("/mcp")).toBe(false);
	});

	it("sends a signed-out visit to sign-in and remembers where it was going", () => {
		expect(
			authRedirectFor(signedOut, at("/testsets", "?tab=uploaded")),
		).toEqual({
			to: "/sign-in",
			search: { redirect: "/testsets?tab=uploaded" },
		});
		expect(authRedirectFor(signedOut, at("/sign-in"))).toBeNull();
	});

	it("sends a signed-in visit away from sign-in and leaves other screens alone", () => {
		expect(authRedirectFor(signedIn, at("/sign-in"))).toEqual({
			to: SIGNED_IN_HOME,
		});
		expect(authRedirectFor(signedIn, at("/testsets"))).toBeNull();
	});
});

describe("safeRedirectPath", () => {
	it("keeps a local path with its search", () => {
		expect(safeRedirectPath("/testsets?tab=uploaded")).toBe(
			"/testsets?tab=uploaded",
		);
	});

	it("falls back to the home screen for anything else", () => {
		for (const unsafe of [
			undefined,
			"",
			"testsets",
			"//evil.example",
			"/\\evil.example",
			"/\t/evil.example",
			"/\n/evil.example",
			"/\r/evil.example",
			"/.//evil.example",
			"/%2e//evil.example",
			"/a/..//evil.example",
			"https://evil.example",
			"/sign-in",
			"/setup?x=1",
		]) {
			expect(safeRedirectPath(unsafe)).toBe(SIGNED_IN_HOME);
		}
	});
});

describe("standalone paths", () => {
	it("names only the setup and sign-in screens", () => {
		expect(isStandaloneAuthPath("/setup")).toBe(true);
		expect(isStandaloneAuthPath("/sign-in")).toBe(true);
		expect(isStandaloneAuthPath("/account/password")).toBe(false);
	});

	it("builds the sign-in address with an encoded redirect", () => {
		expect(signInUrlFor("/testsets?tab=a&b=c")).toBe(
			"/sign-in?redirect=%2Ftestsets%3Ftab%3Da%26b%3Dc",
		);
	});
});
