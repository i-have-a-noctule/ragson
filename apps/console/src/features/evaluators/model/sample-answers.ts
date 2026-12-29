/** Two fixed answers to one question. They show how a metric works and are never the user's data. */
export type SampleAnswerId = "good" | "weak";

export interface SampleAnswer {
	/** The answer without its citation. */
	answer: string;
	citedSource: string;
	/** The passage nearest to the question among the ones that the search found. */
	passage: string;
	/** Every source that the search sent, the best one first. */
	rankedSources: readonly string[];
}

export const SAMPLE_ANSWER_LABELS: Record<SampleAnswerId, string> = {
	good: "A good answer",
	weak: "A weak answer",
};

export const SAMPLE_QUESTION =
	"How much is the daily meal allowance on a business trip?";

export const SAMPLE_CATEGORY = "Benefits";

export const SAMPLE_EXPECTED_ANSWER =
	"The daily meal allowance is 45 euros per day of travel.";

export const SAMPLE_EXPECTED_SOURCES: readonly string[] = [
	"handbook/expenses.md",
	"handbook/per-diem.md",
	"finance/meal-rates.md",
];

export const SAMPLE_ANSWERS: Record<SampleAnswerId, SampleAnswer> = {
	good: {
		answer: "Employees get a meal allowance of 45 euros per day.",
		citedSource: "handbook/expenses.md",
		passage:
			"Employees on a business trip get a meal allowance of 45 euros per day.",
		rankedSources: [
			"policies/travel.md",
			"handbook/expenses.md",
			"faq/parking.md",
			"handbook/per-diem.md",
			"news/2024-offsite.md",
		],
	},
	weak: {
		answer: "You can spend 60 euros on food each day.",
		citedSource: "finance/allowances.md",
		passage:
			"Book flights and hotels through the travel desk at least 14 days before the trip.",
		rankedSources: [
			"policies/travel.md",
			"faq/parking.md",
			"news/2024-offsite.md",
			"handbook/visitors.md",
			"policies/remote-work.md",
		],
	},
};

/** What a metric reads to score an answer; the first seven are also the placeholders of an evaluator. */
export type MetricInput =
	| "question"
	| "answer"
	| "cited_answer"
	| "passages"
	| "expected_answer"
	| "category"
	| "expected_sources"
	| "ranked_sources"
	| "other_answers"
	| "steps"
	| "usage";

const INPUT_LABELS: Record<MetricInput, string> = {
	question: "The question",
	answer: "The answer",
	cited_answer: "The answer with its source",
	passages: "The passages it found",
	expected_answer: "The expected answer",
	category: "The question category",
	expected_sources: "The expected sources",
	ranked_sources: "The sources it found, in order",
	other_answers: "The answers of the other contenders",
	steps: "The steps of the agent",
	usage: "The run of this answer",
};

const isMetricInput = (name: string): name is MetricInput =>
	Object.hasOwn(INPUT_LABELS, name);

export interface MetricInputText {
	label: string;
	text: string;
}

const sourceList = (sources: readonly string[]) => sources.join("\n");

function textOf(input: MetricInput, sampleId: SampleAnswerId): string {
	const sample = SAMPLE_ANSWERS[sampleId];
	const texts: Record<MetricInput, string> = {
		question: SAMPLE_QUESTION,
		answer: sample.answer,
		cited_answer: `${sample.answer} [${sample.citedSource}]`,
		passages: sample.passage,
		expected_answer: SAMPLE_EXPECTED_ANSWER,
		category: SAMPLE_CATEGORY,
		expected_sources: sourceList(SAMPLE_EXPECTED_SOURCES),
		ranked_sources: sourceList(sample.rankedSources),
		other_answers:
			sampleId === "good"
				? "Two of the other three say 45 euros, one says 60 euros"
				: "The other three all say 45 euros",
		steps:
			sampleId === "good"
				? `One search, then it opened ${sample.citedSource}`
				: "Four searches, two of them with the same words",
		usage: "Its start and end time, and what each model call reports",
	};
	return texts[input];
}

/** The texts of a sample answer that a metric reads. A name that Ragson does not know has no text. */
export const sampleInputs = (
	names: readonly string[],
	sampleId: SampleAnswerId,
): MetricInputText[] =>
	names.filter(isMetricInput).map((name) => ({
		label: INPUT_LABELS[name],
		text: textOf(name, sampleId),
	}));
