import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { EnrichmentTechniqueCatalog } from "@/features/strategies";
import type { ContenderDraft } from "../model/contender-draft";
import { WHOLE_INDEX } from "../model/contender-scope";
import { QueryEnrichmentControl } from "./QueryEnrichmentControl";

const entry = (
	technique: EnrichmentTechniqueCatalog["technique"],
	overrides: Partial<EnrichmentTechniqueCatalog> = {},
): EnrichmentTechniqueCatalog => ({
	technique,
	label: technique,
	description: "",
	model_role: technique === "routing" ? "decision" : "enrichment_llm",
	parameters: [],
	available: true,
	unavailable_reason: null,
	...overrides,
});

const contender: ContenderDraft = {
	contenderId: "contender-1",
	name: null,
	strategy: "simple",
	indexId: "default",
	parameters: {},
	enrichment: {},
	languageModel: null,
	enrichmentModel: null,
	embeddingModel: null,
	routingModel: null,
	rerankDecisionModel: null,
	vectorStore: null,
	answerApproach: null,
	scope: WHOLE_INDEX,
};

const techniques = [
	entry("routing", {
		available: false,
		unavailable_reason: "routing needs a decision model",
	}),
	entry("rewriting"),
];

test("a toggle turns its technique on for the contender", async () => {
	const onChange = vi.fn();
	render(
		<QueryEnrichmentControl
			position={1}
			contender={contender}
			techniques={techniques}
			providers={{ status: "loading" }}
			sharedEnrichmentModel="gpt-5-mini"
			onChange={onChange}
			onExplain={vi.fn()}
		/>,
	);

	await userEvent.click(screen.getByRole("switch", { name: "Rewrite" }));

	expect(onChange).toHaveBeenCalledWith({
		...contender,
		enrichment: { rewriting: {} },
	});
	expect(screen.getByRole("switch", { name: "Route" })).toBeDisabled();
	expect(screen.queryByText("Enrichment model")).not.toBeInTheDocument();
});

test("a technique that is on shows as pressed with the enrichment model", () => {
	render(
		<QueryEnrichmentControl
			position={1}
			contender={{ ...contender, enrichment: { rewriting: {} } }}
			techniques={techniques}
			providers={{ status: "loading" }}
			sharedEnrichmentModel="gpt-5-mini"
			onChange={vi.fn()}
			onExplain={vi.fn()}
		/>,
	);

	expect(screen.getByRole("switch", { name: "Rewrite" })).toHaveAttribute(
		"aria-checked",
		"true",
	);
	expect(screen.getByText("Enrichment model")).toBeInTheDocument();
});

test("the info button opens the explainer at its technique", async () => {
	const onExplain = vi.fn();
	render(
		<QueryEnrichmentControl
			position={1}
			contender={contender}
			techniques={techniques}
			providers={{ status: "loading" }}
			sharedEnrichmentModel={null}
			onChange={vi.fn()}
			onExplain={onExplain}
		/>,
	);

	await userEvent.click(
		screen.getByRole("button", { name: "How route works" }),
	);

	expect(onExplain).toHaveBeenCalledWith("routing");
});
