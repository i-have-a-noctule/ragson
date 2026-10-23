import { PanelRightOpen, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ProviderSelection } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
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
	return (
		<DialogPrimitive.Root>
			<DialogPrimitive.Trigger asChild>
				<Button
					type="button"
					variant="quiet"
					disabled={availability !== "available" || chunking === null}
					aria-describedby={
						availability === "too_large"
							? `chunking-preview-limit-${knowledgeBaseId}`
							: undefined
					}
				>
					<PanelRightOpen size={14} aria-hidden="true" />
					Preview every chunk
				</Button>
			</DialogPrimitive.Trigger>
			{availability === "too_large" && (
				<span className="hint" id={`chunking-preview-limit-${knowledgeBaseId}`}>
					Preview is off at {formatInt(MAX_PREVIEW_DOCUMENTS)} documents or
					more.
				</span>
			)}
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content className="drawer">
					<div className="drawer-panel">
						<header className="drawer-head">
							<div className="drawer-heading">
								<DialogPrimitive.Title className="drawer-title">
									Preview every chunk
								</DialogPrimitive.Title>
								<DialogPrimitive.Description className="hint">
									{chunking && `${describeChunking(chunking)}. `}
									Chunks are generated on the fly, one page of documents at a
									time. Nothing is embedded or saved.
								</DialogPrimitive.Description>
							</div>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						<div className="drawer-body scroll-visible">
							<ChunkingPreview
								knowledgeBaseIds={[knowledgeBaseId]}
								chunking={chunking}
								embedding={embedding}
							/>
						</div>
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
