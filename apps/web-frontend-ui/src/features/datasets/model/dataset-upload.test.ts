import { expect, test } from "vitest";

import { datasetNameFromFile, datasetUploadFormData } from "./dataset-upload";

test("names a dataset after its file without the extension", () => {
	expect(datasetNameFromFile("Retrieval basics.csv")).toBe("Retrieval basics");
	expect(datasetNameFromFile("export.v2.json")).toBe("export.v2");
});

test("sends the file, the knowledge base and a name only when given", () => {
	const file = new File(["question,expected_answer\n"], "cases.csv");
	const named = datasetUploadFormData(file, "noctule_corp", " Support ");
	const unnamed = datasetUploadFormData(file, "noctule_corp", "  ");
	expect(named.get("knowledge_base_id")).toBe("noctule_corp");
	expect(named.get("name")).toBe("Support");
	expect(named.get("file")).toBeInstanceOf(File);
	expect(unnamed.has("name")).toBe(false);
});
