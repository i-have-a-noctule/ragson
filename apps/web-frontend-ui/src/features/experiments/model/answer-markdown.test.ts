import { describe, expect, it } from "vitest";

import { citationPathOf, withCitationLinks } from "./answer-markdown";

const LEAVE_POLICY = "parental-vacation/14-parental-leave-policy.md.md";

describe("withCitationLinks", () => {
	it("turns every bracketed source path into a citation link", () => {
		const answer = `**Paid parental leave** gives 16 weeks [${LEAVE_POLICY}].\r\n- Eligibility after 3 months [benefits/eligibility.md]`;

		expect(withCitationLinks(answer)).toBe(
			`**Paid parental leave** gives 16 weeks [${LEAVE_POLICY}](citation:${encodeURIComponent(LEAVE_POLICY)}).\n- Eligibility after 3 months [benefits/eligibility.md](citation:${encodeURIComponent("benefits/eligibility.md")})`,
		);
	});

	it("gives each source of a bracket with several sources its own link", () => {
		expect(withCitationLinks("[hr/leave.md, benefits/eligibility.md]")).toBe(
			`[hr/leave.md](citation:${encodeURIComponent("hr/leave.md")}) [benefits/eligibility.md](citation:${encodeURIComponent("benefits/eligibility.md")})`,
		);
	});

	it("leaves brackets without a file extension, versions, links and code alone", () => {
		const answer =
			"See [note], [3.2], [v1.5] and [the guide](https://example.com/guide.md). Run `cat [config.yaml]`.\n```\n[data.csv]\n```";

		expect(withCitationLinks(answer)).toBe(answer);
	});
});

describe("citationPathOf", () => {
	it("reads the full path back from a citation link only", () => {
		expect(
			citationPathOf(`citation:${encodeURIComponent("hr/leave (2026).md")}`),
		).toBe("hr/leave (2026).md");
		expect(citationPathOf("https://example.com")).toBeNull();
		expect(citationPathOf(undefined)).toBeNull();
	});
});
