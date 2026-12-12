import { render } from "@testing-library/react";
import { expect, test } from "vitest";

import { Markdown } from "./Markdown";

test("renders GitHub Markdown and drops raw HTML", () => {
	const { container } = render(
		<Markdown
			text={
				"**bold**\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- one\n  - nested\n\n<script>alert(1)</script>"
			}
		/>,
	);

	expect(container.querySelector("strong")?.textContent).toBe("bold");
	expect(container.querySelector("table")).not.toBeNull();
	expect(container.querySelector("ul ul li")?.textContent).toBe("nested");
	expect(container.querySelector("script")).toBeNull();
	expect(container.textContent).not.toContain("alert");
});

test("an inline text keeps no block element", () => {
	const { container } = render(
		<Markdown text={"Covers **policy** pages\n\n- and lists"} isInline />,
	);

	expect(container.querySelector("p, ul, li")).toBeNull();
	expect(container.querySelector("strong")?.textContent).toBe("policy");
});

test("an unsafe link loses its address", () => {
	const { container } = render(<Markdown text={"[x](javascript:alert(1))"} />);

	expect(container.querySelector("a")?.getAttribute("href")).toBe("");
});

test("images are never fetched", () => {
	const { container } = render(
		<Markdown text={"![chart](https://example.com/x.png)"} />,
	);

	expect(container.querySelector("img")).toBeNull();
});
