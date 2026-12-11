import { expect, test } from "vitest";

import { isDemoRecord } from "./demo-records";

test("only an id that starts with demo_ is a demo", () => {
	expect(isDemoRecord("demo_noctule_corp")).toBe(true);
	expect(isDemoRecord("noctule_corp")).toBe(false);
	expect(isDemoRecord("my_demo_notes")).toBe(false);
});
