import { formatInt } from "@/shared/lib/format";
import type { GenerationImages, TestsetDepth } from "./testset-types";

/** One line before the start; null when the knowledge base holds no images. */
export function generationImagesText(
	images: GenerationImages,
	depth: TestsetDepth,
): string | null {
	const imageCases = images.image_cases[depth] ?? 0;
	if (imageCases === 0) return null;
	if (images.reads_images === false)
		return `${images.model} cannot read images, so this test set has no image questions.`;
	if (images.reads_images === null)
		return `Ragson does not know if ${images.model} reads images. If it does not, the image questions are left out.`;
	const source = imageCases === 1 ? "question comes" : "questions come";
	return `${formatInt(imageCases)} ${source} from images. Each one uses 2 model calls or more.`;
}
