/**
 * What the form says about images before a generation starts.
 *
 * Catches:
 * - a text-only model that the form promises image questions for
 * - a model that Ragson does not know, shown as one that cannot read images
 * - a notice about images on a knowledge base that has none
 */
import { expect, test } from "vitest";
import { generationImagesText } from "./generation-images";

const images = {
	image_count: 4,
	image_cases: { quick: 1, balanced: 2, extensive: 4 },
	model: "gpt-text",
};

test.each([
	[
		{ ...images, reads_images: true },
		{
			model: null,
			text: "2 questions come from images. Each one uses 2 model calls or more.",
		},
	],
	[
		{ ...images, reads_images: false },
		{
			model: "gpt-text",
			text: "cannot read images, so this test set has no image questions.",
		},
	],
	[
		{ ...images, reads_images: null },
		{
			model: "gpt-text",
			text: "may not read images: Ragson does not know this model. If it does not, the image questions are left out.",
		},
	],
	[
		{
			image_count: 0,
			image_cases: { quick: 0, balanced: 0, extensive: 0 },
			model: "gpt-text",
			reads_images: false,
		},
		null,
	],
])("the notice fits the images and the model", (generation, text) => {
	expect(generationImagesText(generation, "balanced")).toEqual(text);
});
