import { expect, test } from "vitest";

import { textLanguageOf } from "./text-language";

test("reads only a language the backend knows", () => {
	expect(textLanguageOf("spanish")).toBe("spanish");
	expect(textLanguageOf("french")).toBeUndefined();
});
