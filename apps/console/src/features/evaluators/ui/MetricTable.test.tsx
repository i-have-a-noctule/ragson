import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { type Metric, metricOfEvaluator } from "../model/metrics";
import { customMetricLoop } from "./custom-metric-loop";
import { MetricTable } from "./MetricTable";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));

const READY_MADE = metricOfEvaluator({
	evaluator_id: "concise",
	source: "built_in",
	name: "Concise",
	description: "The answer is short.",
	instruction: "Is {{answer}} short?",
	pass_criterion: "Short.",
	fail_criterion: "Long.",
	version: "1",
	updated_at: null,
});

const METRICS: Metric[] = [
	READY_MADE,
	{
		...READY_MADE,
		id: "correctness_probability",
		label: "Correct",
		scorer: "judge",
	},
	{ ...READY_MADE, id: "evl_1", label: "Polite", scorer: "written_by_you" },
	{
		...READY_MADE,
		id: "token_recall",
		label: "Token recall",
		scorer: "formula",
		measurement: {
			goodMeaning: "",
			examples: {
				good: { inputs: [], score: { value: 1, reason: "" } },
				weak: { inputs: [], score: { value: 0, reason: "" } },
			},
			formatValue: String,
		},
	},
];

const show = (props: Partial<ComponentProps<typeof MetricTable>> = {}) =>
	render(
		<MetricTable
			metrics={METRICS}
			editedJudgeIds={[]}
			isPending={false}
			loopOf={() => customMetricLoop}
			{...props}
		/>,
	);

const actionOf = (name: string) => {
	const row = screen.getByRole("link", { name }).closest("tr");
	if (!row) throw new Error(`No row for ${name}`);
	const links = within(row).getAllByRole("link");
	return links.at(-1)?.textContent;
};

test("every row has one action: a prompt is edited with the same words, whoever wrote it", () => {
	show();
	expect(["Concise", "Correct", "Polite"].map(actionOf)).toEqual([
		"Edit prompt",
		"Edit prompt",
		"Edit prompt",
	]);
	expect(actionOf("Token recall")).toBe("How it works");
	expect(screen.getByRole("columnheader", { name: "Action" })).toBeVisible();
});

test("the menu lists the steps that have metrics, and marks the one on screen", async () => {
	Element.prototype.scrollTo = vi.fn();
	show({
		metrics: [READY_MADE, { ...METRICS[3], stage: "retrieval" }],
	});
	const menu = screen.getByRole("navigation", { name: "Sections of metrics" });
	const [answer, retrieval] = within(menu).getAllByRole("button");
	expect(within(menu).getAllByRole("button")).toHaveLength(2);
	expect(answer).toHaveAttribute("aria-current", "true");
	await userEvent.click(retrieval);
	expect(retrieval).toHaveAttribute("aria-current", "true");
	expect(answer).not.toHaveAttribute("aria-current");
});
