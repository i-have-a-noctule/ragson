import { expect, test } from "vitest";

import { testsetNameFromFile, testsetUploadFormData } from "./testset-upload";

test("names a testset after its file without the extension", () => {
	expect(testsetNameFromFile("Retrieval basics.csv")).toBe("Retrieval basics");
	expect(testsetNameFromFile("export.v2.json")).toBe("export.v2");
});

test("sends the file, the knowledge base and a name only when given", () => {
	const file = new File(["question,expected_answer\n"], "cases.csv");
	const named = testsetUploadFormData(file, "noctule_corp", " Support ");
	const unnamed = testsetUploadFormData(file, "noctule_corp", "  ");
	expect(named.get("knowledge_base_id")).toBe("noctule_corp");
	expect(named.get("name")).toBe("Support");
	expect(named.get("file")).toBeInstanceOf(File);
	expect(unnamed.has("name")).toBe(false);
});
