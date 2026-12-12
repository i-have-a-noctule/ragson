import { z } from "zod";

export const TESTSET_DETAIL_TABS = [
	"cases",
	"generation",
	"experiments",
	"details",
] as const;

export type TestsetDetailTab = (typeof TESTSET_DETAIL_TABS)[number];

export const TESTSET_DETAIL_TAB_TITLES: Record<TestsetDetailTab, string> = {
	cases: "Cases",
	generation: "How it was made",
	experiments: "Experiments",
	details: "Details",
};

export const isTestsetDetailTab = (value: string): value is TestsetDetailTab =>
	TESTSET_DETAIL_TABS.some((tab) => tab === value);

/** The tabs of one testset: How it was made shows only for a testset an agent wrote. */
export const visibleTestsetDetailTabs = (
	isGenerated: boolean,
): TestsetDetailTab[] =>
	TESTSET_DETAIL_TABS.filter((tab) => tab !== "generation" || isGenerated);

export const activeTestsetDetailTab = (
	tab: TestsetDetailTab | undefined,
	isGenerated: boolean,
): TestsetDetailTab =>
	tab && visibleTestsetDetailTabs(isGenerated).includes(tab) ? tab : "cases";

export const testsetDetailSearchSchema = z.object({
	tab: z.enum(TESTSET_DETAIL_TABS).optional().catch(undefined),
});

export type TestsetDetailSearch = z.infer<typeof testsetDetailSearchSchema>;
