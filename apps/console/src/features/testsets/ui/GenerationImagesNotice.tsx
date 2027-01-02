import { Link } from "@tanstack/react-router";
import type { ProviderSelection } from "@/features/providers";
import { Alert } from "@/shared/ui/Alert";
import { ArrowRightIcon } from "@/shared/ui/icons";
import { useGenerationImages } from "../api/testset-queries";
import { generationImagesText } from "../model/generation-images";
import type { TestsetDepth } from "../model/testset-types";

interface GenerationImagesNoticeProps {
	knowledgeBaseId: string | null;
	languageModel: ProviderSelection | null;
	depth: TestsetDepth;
}

export function GenerationImagesNotice({
	knowledgeBaseId,
	languageModel,
	depth,
}: GenerationImagesNoticeProps) {
	const { data: images } = useGenerationImages(knowledgeBaseId, languageModel);
	const text = images ? generationImagesText(images, depth) : null;
	if (!text) return null;
	return (
		<Alert tone="notice">
			<span>{text}</span>
			{images?.reads_images === false && (
				<Link to="/providers">
					Open Models
					<ArrowRightIcon size={12} aria-hidden="true" />
				</Link>
			)}
		</Alert>
	);
}
