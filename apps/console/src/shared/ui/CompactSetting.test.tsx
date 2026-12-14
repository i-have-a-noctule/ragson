import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { PenLineIcon } from "@/shared/ui/icons";

import { CompactChoiceSetting } from "./CompactSetting";

const options = [
	{ value: "single_prompt", label: "Single prompt" },
	{ value: "cite_first", label: "Cite first" },
];

test("picks another option and marks the setting as changed", async () => {
	const onValueChange = vi.fn();
	const { container, rerender } = render(
		<CompactChoiceSetting
			id="answer-style"
			label="Answer style"
			icon={PenLineIcon}
			guidance="Default Single prompt."
			isChanged={false}
			value="single_prompt"
			options={options}
			onValueChange={onValueChange}
		/>,
	);
	expect(
		screen.getByRole("combobox", { name: "Answer style" }),
	).toHaveTextContent("Single prompt");

	await userEvent.click(screen.getByRole("combobox", { name: "Answer style" }));
	await userEvent.click(screen.getByRole("option", { name: "Cite first" }));
	expect(onValueChange).toHaveBeenCalledWith("cite_first");

	rerender(
		<CompactChoiceSetting
			id="answer-style"
			label="Answer style"
			icon={PenLineIcon}
			guidance="Default Single prompt."
			isChanged
			value="cite_first"
			options={options}
			onValueChange={onValueChange}
		/>,
	);
	expect(container.querySelector(".compact-setting")).toHaveAttribute(
		"data-changed",
		"true",
	);
});
