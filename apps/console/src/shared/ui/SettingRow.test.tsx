import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { BooleanSetting, ChoiceSetting, NumberSetting } from "./SettingRow";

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

test("picks a choice from its list and offers a restore once it changed", async () => {
	const onValueChange = vi.fn();
	const onRestore = vi.fn();
	render(
		<ChoiceSetting
			id="fusion"
			title="Fusion method"
			value="relative_score_fusion"
			options={[
				{ value: "reciprocal_rank_fusion", label: "Reciprocal rank" },
				{ value: "relative_score_fusion", label: "Relative score" },
			]}
			defaultText="Reciprocal rank"
			isChanged
			onValueChange={onValueChange}
			onRestore={onRestore}
		/>,
	);

	await userEvent.click(
		screen.getByRole("combobox", { name: "Fusion method" }),
	);
	await userEvent.click(
		screen.getByRole("option", { name: "Reciprocal rank" }),
	);
	expect(onValueChange).toHaveBeenCalledWith("reciprocal_rank_fusion");

	await userEvent.click(
		screen.getByRole("button", {
			name: "Restore Fusion method to Reciprocal rank",
		}),
	);
	expect(onRestore).toHaveBeenCalledOnce();
});

test("gives a decimal setting a slider and its field instead of the stepper", async () => {
	const onDraftChange = vi.fn();
	render(
		<NumberSetting
			id="temperature"
			title="Answer temperature"
			draft="0.2"
			value={0.2}
			defaultValue={0.2}
			defaultText="0.2"
			range={{ minimum: 0, maximum: 2, step: 0.1 }}
			isChanged={false}
			onDraftChange={onDraftChange}
			onRestore={() => {}}
		/>,
	);
	expect(
		screen.queryByRole("button", { name: "Increase Answer temperature" }),
	).toBeNull();
	expect(screen.getByRole("slider")).toBeInTheDocument();

	const field = screen.getByLabelText("Answer temperature", {
		selector: "input",
	});
	await userEvent.type(field, "5");
	expect(onDraftChange).toHaveBeenLastCalledWith("0.25");
});
