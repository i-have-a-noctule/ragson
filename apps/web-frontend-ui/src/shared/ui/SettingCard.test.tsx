import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { BooleanSetting, NumberSetting } from "./SettingCard";

const range = { minimum: 1, maximum: 50, step: 1 };

test("steps the value and offers a restore only once it changed", async () => {
	const onDraftChange = vi.fn();
	const onRestore = vi.fn();
	const { rerender } = render(
		<NumberSetting
			id="judge"
			title="Candidates to judge"
			draft="20"
			value={20}
			defaultValue={20}
			defaultText="20"
			range={range}
			isChanged={false}
			onDraftChange={onDraftChange}
			onRestore={onRestore}
		/>,
	);
	expect(screen.queryByRole("button", { name: /Restore/ })).toBeNull();

	await userEvent.click(
		screen.getByRole("button", { name: "Increase Candidates to judge" }),
	);
	expect(onDraftChange).toHaveBeenCalledWith("21");

	rerender(
		<NumberSetting
			id="judge"
			title="Candidates to judge"
			draft="50"
			value={50}
			defaultValue={20}
			defaultText="20"
			range={range}
			isChanged
			onDraftChange={onDraftChange}
			onRestore={onRestore}
		/>,
	);
	expect(
		screen.getByRole("button", { name: "Increase Candidates to judge" }),
	).toBeDisabled();
	await userEvent.click(
		screen.getByRole("button", { name: "Restore Candidates to judge to 20" }),
	);
	expect(onRestore).toHaveBeenCalledOnce();
});

test("flips an on/off setting through its switch", async () => {
	const onCheckedChange = vi.fn();
	render(
		<BooleanSetting
			id="drop"
			title="Drop passages judged irrelevant"
			checked
			defaultText="on"
			isChanged={false}
			onCheckedChange={onCheckedChange}
			onRestore={() => {}}
		/>,
	);
	const toggle = screen.getByRole("switch", {
		name: "Drop passages judged irrelevant",
	});
	expect(toggle).toHaveAttribute("aria-checked", "true");
	await userEvent.click(toggle);
	expect(onCheckedChange).toHaveBeenCalledWith(false);
});
