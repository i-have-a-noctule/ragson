import { useState } from "react";
import type { ProviderSelection } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { PanelRightOpenIcon } from "@/shared/ui/icons";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { describeChunking } from "../model/chunkers";
import {
	MAX_PREVIEW_DOCUMENTS,
	previewAvailability,
} from "../model/chunking-preview";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { ChunkingPreview } from "./ChunkingPreview";

interface ChunkingPreviewDrawerProps {
	knowledgeBaseId: string;
	documentCount: number | undefined;
	chunking: ChunkingConfig | null;
	embedding: ProviderSelection | null;
}

export function ChunkingPreviewDrawer({
	knowledgeBaseId,
	documentCount,
	chunking,
	embedding,
}: ChunkingPreviewDrawerProps) {
	const availability = previewAvailability(documentCount);
	const [isOpen, setIsOpen] = useState(false);
	return (
		<>
			<Button
				type="button"
				variant="quiet"
				aria-haspopup="dialog"
				disabled={availability !== "available" || chunking === null}
				aria-describedby={
					availability === "too_large"
						? `chunking-preview-limit-${knowledgeBaseId}`
						: undefined
				}
				onClick={() => setIsOpen(true)}
			>
				<PanelRightOpenIcon size={14} aria-hidden="true" />
				Preview every chunk
			</Button>
			{availability === "too_large" && (
				<span className="hint" id={`chunking-preview-limit-${knowledgeBaseId}`}>
					Preview is off at {formatInt(MAX_PREVIEW_DOCUMENTS)} documents or
					more.
				</span>
			)}
			<SideDrawer
				isOpen={isOpen}
				title="Preview every chunk"
				description={
					<>
						{chunking && `${describeChunking(chunking)}. `}
						Chunks are generated on the fly, one page of documents at a time.
						Nothing is embedded or saved.
					</>
				}
				onClose={() => setIsOpen(false)}
			>
				<ChunkingPreview
					knowledgeBaseIds={[knowledgeBaseId]}
					chunking={chunking}
					embedding={embedding}
				/>
			</SideDrawer>
		</>
	);
}
