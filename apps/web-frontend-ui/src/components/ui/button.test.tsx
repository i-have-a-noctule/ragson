import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { Button } from "./button";

test("calls onClick when pressed", async () => {
	const onClick = vi.fn();
	render(<Button onClick={onClick}>Check again</Button>);

	await userEvent.click(screen.getByRole("button", { name: "Check again" }));

	expect(onClick).toHaveBeenCalledOnce();
});
