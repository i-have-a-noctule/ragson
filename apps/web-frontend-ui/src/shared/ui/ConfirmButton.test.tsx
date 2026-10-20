import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { ConfirmButton } from "./ConfirmButton";

test("asks for a second click and shows the consequence before it runs", async () => {
	const onConfirm = vi.fn(async () => {});
	render(
		<ConfirmButton
			label="Delete"
			confirmLabel="Delete for good"
			confirmNote="Role defaults that use it are cleared."
			onConfirm={onConfirm}
		/>,
	);

	await userEvent.click(screen.getByRole("button", { name: "Delete" }));
	expect(onConfirm).not.toHaveBeenCalled();
	expect(screen.getByRole("status")).toHaveTextContent(
		"Role defaults that use it are cleared.",
	);

	await userEvent.click(
		screen.getByRole("button", { name: "Delete for good" }),
	);
	expect(onConfirm).toHaveBeenCalledOnce();
});
