import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { ScrollTextIcon } from "@/shared/ui/icons";
import { PromptEditor } from "./PromptEditor";
import { placeCaret, promptOf } from "./prompt-dom";

const VARIABLES = ["answer", "question", "category"].map((name) => ({
	name,
	description: `The ${name}.`,
}));

function Harness({ initial }: { initial: string }) {
	const [value, setValue] = useState(initial);
	return (
		<>
			<PromptEditor
				id="prompt"
				label="Evaluation prompt"
				icon={ScrollTextIcon}
				value={value}
				syntax="placeholder"
				variables={VARIABLES}
				variableNames={VARIABLES.map(({ name }) => name)}
				placeholder="Write it"
				onChange={setValue}
			/>
			<output>{value}</output>
		</>
	);
}

const editor = () => screen.getByRole("textbox", { name: "Evaluation prompt" });
const chips = () => editor().querySelectorAll(".prompt-variable");

test("a stored variable shows as a chip with a plain name", () => {
	render(<Harness initial="Is {{answer}} short?" />);

	expect(editor()).toHaveTextContent("Is answer short?");
	expect(chips()).toHaveLength(1);
	expect(promptOf(editor())).toBe("Is {{answer}} short?");
});

test("the bar inserts a variable where the caret was", () => {
	render(<Harness initial="Is  short?" />);
	placeCaret(editor(), 3);
	fireEvent.keyUp(editor());
	fireEvent.click(screen.getByRole("button", { name: "answer" }));

	expect(screen.getByRole("status")).toHaveTextContent("Is {{answer}} short?");
	expect(chips()).toHaveLength(1);
});

test("a variable typed by hand becomes a chip", () => {
	render(<Harness initial="" />);
	editor().textContent = "Is {{question}}";
	fireEvent.input(editor());

	expect(chips()).toHaveLength(1);
	expect(screen.getByRole("status")).toHaveTextContent("Is {{question}}");
});

test("Enter adds a line, and rare variables wait behind one button", () => {
	render(<Harness initial="One" />);
	placeCaret(editor(), 3);
	fireEvent.keyDown(editor(), { key: "Enter" });

	expect(promptOf(editor())).toBe("One\n");
	expect(screen.queryByRole("button", { name: "category" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "1 more" }));
	expect(screen.getByRole("button", { name: "category" })).toBeVisible();
});
