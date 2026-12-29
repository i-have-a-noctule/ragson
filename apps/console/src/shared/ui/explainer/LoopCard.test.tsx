import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { ConceptLoop } from "./concept-loop";
import { text } from "./explainer-marks";
import { LoopLabel } from "./LoopCard";

const LOOP: ConceptLoop = {
	name: "Overlap",
	question: "How much comes again?",
	better: "lower",
	loadScene: async () => (root) => {
		text(root, 12, 20, "a drawing");
	},
};

beforeEach(() => {
	// jsdom has no media queries; the reduced motion frame is the finished drawing.
	window.matchMedia = vi.fn().mockReturnValue({ matches: true });
});

const renderLabel = () =>
	render(
		<LoopLabel loop={LOOP} note="Default 200.">
			Characters again
		</LoopLabel>,
	);

const playButton = () =>
	screen.getByRole("button", { name: "Play how Overlap works" });

it("plays on hover and closes when the pointer leaves", async () => {
	renderLabel();
	await userEvent.hover(screen.getByText("Characters again"));
	const card = await screen.findByRole("tooltip");
	expect(card).toHaveTextContent("How much comes again?");
	expect(card).toHaveTextContent("Lower is better");
	expect(card).toHaveTextContent("Default 200.");
	expect(await screen.findByText("a drawing")).toBeInTheDocument();
	await userEvent.unhover(screen.getByText("Characters again"));
	await vi.waitFor(() =>
		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
	);
});

it("plays on keyboard focus and closes on Escape and on scroll", async () => {
	renderLabel();
	await userEvent.tab();
	expect(playButton()).toHaveFocus();
	expect(await screen.findByRole("tooltip")).toBeInTheDocument();
	await userEvent.keyboard("{Escape}");
	expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
	await userEvent.keyboard("{Enter}");
	expect(screen.getByRole("tooltip")).toBeInTheDocument();
	act(() => {
		fireEvent.scroll(window);
	});
	expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("toggles on a tap", async () => {
	renderLabel();
	await userEvent.pointer({ keys: "[TouchA]", target: playButton() });
	expect(screen.getByRole("tooltip")).toBeInTheDocument();
	await userEvent.pointer({ keys: "[TouchA]", target: playButton() });
	expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("shows only the label without a loop", () => {
	render(<LoopLabel loop={undefined}>Rows</LoopLabel>);
	expect(screen.getByText("Rows")).toBeInTheDocument();
	expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
