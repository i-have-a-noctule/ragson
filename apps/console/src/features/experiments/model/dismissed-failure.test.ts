import { expect, test } from "vitest";
import { isDismissedFailure } from "./dismissed-failure";

test("the closed failure stays hidden", () => {
	expect(isDismissedFailure("prueba-intensa", "prueba-intensa")).toBe(true);
});

test("a newer failure shows again", () => {
	expect(isDismissedFailure("prueba-intensa", "segunda-prueba")).toBe(false);
});

test("nothing is hidden before the first close", () => {
	expect(isDismissedFailure(null, "prueba-intensa")).toBe(false);
});
