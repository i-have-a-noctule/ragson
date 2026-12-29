// Mirrors EVALUATOR_SAMPLES in ragson_sdk/evaluation/built_in_evaluators.py: the two answers that a test scores.
export const TRIAL_QUESTION =
	"Which policy covers fire damage to a rented flat?";

const GOOD_ANSWER = "Policy POL-221 covers fire damage to a rented flat.";

/** The label is the one that the server gives back with the score. */
export const TRIAL_SAMPLES: readonly { label: string; answer: string }[] = [
	{ label: "Good answer", answer: GOOD_ANSWER },
	{
		label: "Bad answer",
		answer:
			"You are covered. You are covered by your policy, and policies usually cover a lot of things, like theft from a car, so you are covered.",
	},
];

/** What each variable holds for the good answer. */
export const TRIAL_SAMPLE_VALUES: Readonly<Record<string, string>> = {
	question: TRIAL_QUESTION,
	answer: GOOD_ANSWER,
	cited_answer:
		"Policy POL-221 covers fire damage to a rented flat [policies/pol-221.md].",
	passages:
		"[1] (policies/pol-221.md) Policy POL-221 covers fire, smoke and water damage to rented homes, flats included.\n\n[2] (policies/pol-118.md) Policy POL-118 covers theft from a parked car.",
	expected_answer: GOOD_ANSWER,
	category: "coverage",
	expected_sources: "policies/pol-221.md",
};
