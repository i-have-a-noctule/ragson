import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MetricExplainerDrawer } from "./MetricExplainerDrawer";

describe("MetricExplainerDrawer", () => {
	it("explains the metric it opens at, with its copy and caveats", () => {
		render(
			<MetricExplainerDrawer
				topic="token_recall"
				onTopicChange={vi.fn()}
				onClose={vi.fn()}
			/>,
		);
		expect(
			screen.getByRole("dialog", { name: "How metrics work" }),
		).toBeInTheDocument();
		expect(screen.getByRole("combobox", { name: "Metric" })).toHaveTextContent(
			"Token recall",
		);
		expect(
			screen.getByText(
				"How many content words of the expected answer appear in the answer?",
			),
		).toBeInTheDocument();
		expect(screen.getByText("Needs a test set")).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: "Watch out for" }),
		).toBeInTheDocument();
	});

	it("closes from its Close action", () => {
		const onClose = vi.fn();
		render(
			<MetricExplainerDrawer
				topic="gate_pass_rate"
				onTopicChange={vi.fn()}
				onClose={onClose}
			/>,
		);
		expect(screen.queryByText("Needs a test set")).not.toBeInTheDocument();
		const closeActions = screen.getAllByRole("button", { name: "Close" });
		fireEvent.click(closeActions[closeActions.length - 1]);
		expect(onClose).toHaveBeenCalled();
	});

	it("renders nothing without a topic", () => {
		render(
			<MetricExplainerDrawer
				topic={null}
				onTopicChange={vi.fn()}
				onClose={vi.fn()}
			/>,
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});
