import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { CHUNKERS } from "../model/chunkers";
import { ChunkingStrategyFields } from "./ChunkingStrategyFields";

// jsdom has no matchMedia, and the explainer asks it whether to play.
beforeEach(() => {
	vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

const renderFields = () => {
	const onChunkerChange = vi.fn();
	render(
		<ChunkingStrategyFields
			chunker="recursive"
			parameters={[]}
			parametersFailure={null}
			onRetryParameters={vi.fn()}
			drafts={{}}
			includeBreadcrumb={false}
			invalidKey={null}
			onChunkerChange={onChunkerChange}
			onDraftChange={vi.fn()}
			onIncludeBreadcrumbChange={vi.fn()}
		/>,
	);
	return onChunkerChange;
};

test("every chunk strategy has an explainer", () => {
	renderFields();
	for (const { label } of CHUNKERS)
		expect(
			screen.getByRole("button", {
				name: `See how ${label.toLowerCase()} works`,
			}),
		).toBeEnabled();
});

test("an explainer opens without choosing its strategy, and its action chooses it", async () => {
	const onChunkerChange = renderFields();
	await userEvent.click(
		screen.getByRole("button", { name: "See how fixed size works" }),
	);
	const drawer = screen.getByRole("dialog", { name: "Fixed size" });
	expect(onChunkerChange).not.toHaveBeenCalled();
	await userEvent.click(
		within(drawer).getByRole("button", { name: "Use fixed size" }),
	);
	expect(onChunkerChange).toHaveBeenCalledWith("fixed_size");
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
