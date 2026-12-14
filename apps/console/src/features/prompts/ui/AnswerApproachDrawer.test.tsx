import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { promptKeys } from "../api/prompt-queries";
import type { PromptList } from "../model/prompt-types";
import { AnswerApproachDrawer } from "./AnswerApproachDrawer";

const APPROACHES: PromptList = {
	contract: "Cite every claim.",
	prompts: [
		{
			prompt_id: "direct",
			source: "built_in",
			name: "Direct",
			description: "",
			text: "",
			updated_at: null,
		},
		{
			prompt_id: "prm_1",
			source: "saved",
			name: "Legal tone",
			description: "",
			text: "Answer like a contract clerk.",
			updated_at: "2026-12-12T00:00:00Z",
		},
	],
};
const onUse = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	client.setQueryData(promptKeys.list(), APPROACHES);
	render(
		<QueryClientProvider client={client}>
			<AnswerApproachDrawer
				contenderTitle="Simple"
				onUse={onUse}
				onSaved={vi.fn()}
				onDeleted={vi.fn()}
				onClose={onClose}
			/>
		</QueryClientProvider>,
	);
});

test("Use picks the approach and closes the drawer", () => {
	fireEvent.click(screen.getByRole("button", { name: "Use Legal tone" }));

	expect(onUse).toHaveBeenCalledWith(APPROACHES.prompts[1]);
	expect(onClose).toHaveBeenCalledOnce();
});

test("only a saved approach can be edited or deleted", () => {
	expect(screen.queryByRole("button", { name: "Edit Direct" })).toBeNull();
	expect(screen.queryByRole("button", { name: "Delete Direct" })).toBeNull();
	expect(screen.getByRole("button", { name: "Edit Legal tone" })).toBeTruthy();
});

test("closing with unsaved changes asks first, and Cancel returns to the list", () => {
	fireEvent.click(screen.getByRole("button", { name: "Edit Legal tone" }));
	fireEvent.change(screen.getByLabelText("Approach name"), {
		target: { value: "Clerk" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Close" }));

	expect(onClose).not.toHaveBeenCalled();
	expect(screen.getByText(/lose your changes/)).toBeTruthy();

	fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
	expect(screen.getByRole("button", { name: "Use Legal tone" })).toBeTruthy();
	expect(screen.queryByText(/lose your changes/)).toBeNull();
});
