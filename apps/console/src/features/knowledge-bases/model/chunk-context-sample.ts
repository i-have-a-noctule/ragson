import type { ChunkContextMode } from "./knowledge-base-types";

interface SampleMatch {
	/** How much of the bar fills, from 0 to 1. It is illustrative, not a measured score. */
	share: number;
	verdict: string;
}

const CHUNK = "The Customer Success lead decides within 15 minutes.";

/** The document of the chunk strategy explainers, seen from one chunk that does not name its subject. */
export const CHUNK_CONTEXT_SAMPLE = {
	fileName: "support-tiers.md",
	passages: [
		"# Support tiers",
		"Gold customers get a first reply within 2 hours.",
		"## Escalation",
		"Any customer can ask to escalate a ticket to SEV-1.",
		CHUNK,
		"## Billing",
		"Invoices are due within 30 days.",
	],
	chunk: CHUNK,
	context:
		"From the support tiers guide, section Escalation: who approves a request to escalate a ticket to SEV-1.",
	question: "Who approves an escalation to SEV-1?",
	matches: {
		none: { share: 0.3, verdict: "Weak match" },
		contextual: { share: 0.82, verdict: "Better match" },
		late: { share: 0.82, verdict: "Better match" },
	} satisfies Record<ChunkContextMode, SampleMatch>,
};
