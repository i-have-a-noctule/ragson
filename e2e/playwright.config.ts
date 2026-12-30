import { defineConfig, devices } from "@playwright/test";
import { ADMIN_SESSION, requiredVariable } from "./fixtures/environment.js";

export default defineConfig({
	testDir: "tests",
	// A flaky test is a defect of the app or of the test, so nothing hides it.
	retries: 0,
	forbidOnly: true,
	workers: 2,
	timeout: 90_000,
	expect: { timeout: 15_000 },
	reporter: [["list"], ["html", { open: "never" }]],
	use: {
		...devices["Desktop Chrome"],
		viewport: { width: 1440, height: 900 },
		baseURL: requiredVariable("E2E_WEB_URL"),
		trace: "retain-on-failure",
	},
	projects: [
		{ name: "first run", testMatch: "first-run.setup.ts" },
		{
			name: "flows",
			testMatch: "*.spec.ts",
			dependencies: ["first run"],
			use: { storageState: ADMIN_SESSION },
		},
	],
});
