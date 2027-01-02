import { formatInt } from "@/shared/lib/format";
import type { GenerationImages, TestsetDepth } from "./testset-types";

export interface GenerationImagesText {
	/** The model that starts the sentence, when the sentence is about it. */
	model: string | null;
	text: string;
}

/** One line before the start; null when the knowledge base holds no images. */
export function generationImagesText(
	images: GenerationImages,
	depth: TestsetDepth,
): GenerationImagesText | null {
	const imageCases = images.image_cases[depth] ?? 0;
	if (imageCases === 0) return null;
	if (images.reads_images === false)
		return {
			model: images.model,
			text: "cannot read images, so this test set has no image questions.",
		};
	if (images.reads_images === null)
		return {
			model: images.model,
			text: "may not read images: Ragson does not know this model. If it does not, the image questions are left out.",
		};
	const source = imageCases === 1 ? "question comes" : "questions come";
	return {
		model: null,
		text: `${formatInt(imageCases)} ${source} from images. Each one uses 2 model calls or more.`,
	};
}
