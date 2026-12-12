import { render } from "@testing-library/react";
import { expect, test } from "vitest";

import { signalShowsAt } from "./icon-drawing";
import { AlertIcon, FlaskIcon } from "./index";

test("shows the signal colour only at 20 px and larger", () => {
	expect(signalShowsAt(undefined)).toBe(false);
	expect(signalShowsAt(14)).toBe(false);
	expect(signalShowsAt(19.5)).toBe(false);
	expect(signalShowsAt(20)).toBe(true);
	expect(signalShowsAt("24px")).toBe(true);
});

test("marks the signal part and turns it on from the size", () => {
	const { container, rerender } = render(<FlaskIcon size={14} />);
	const svg = container.querySelector("svg");
	expect(svg).toHaveAttribute("aria-hidden", "true");
	expect(svg).not.toHaveAttribute("data-signal");
	expect(container.querySelectorAll(".icon-signal")).toHaveLength(1);

	rerender(<FlaskIcon size={24} />);
	expect(container.querySelector("svg")).toHaveAttribute("data-signal", "on");
});

test("a failure icon gives its signal the error tone and a labelled icon is not hidden", () => {
	const { container } = render(<AlertIcon aria-label="Failed" />);
	const svg = container.querySelector("svg");
	expect(svg).toHaveAttribute("data-signal-tone", "error");
	expect(svg).not.toHaveAttribute("aria-hidden");
});
