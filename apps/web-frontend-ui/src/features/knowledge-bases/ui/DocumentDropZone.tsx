import { X } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";

import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import { UPLOAD_LIMITATION_NOTE } from "../model/conversion-limitations";
import {
	ACCEPT_ATTRIBUTE,
	fileSizeLabel,
	MAX_FILE_BYTES,
	MAX_FILES,
	MAX_TOTAL_BYTES,
} from "../model/upload-limits";

const fileKey = (file: File) =>
	`${file.name}:${file.size}:${file.lastModified}`;

function withAddedFiles(current: readonly File[], added: readonly File[]) {
	const knownKeys = new Set(current.map(fileKey));
	return [...current, ...added.filter((file) => !knownKeys.has(fileKey(file)))];
}

interface DocumentDropZoneProps {
	files: readonly File[];
	isDisabled: boolean;
	onFilesChange: (files: File[]) => void;
}

export function DocumentDropZone({
	files,
	isDisabled,
	onFilesChange,
}: DocumentDropZoneProps) {
	const fileInput = useRef<HTMLInputElement>(null);
	const [isDragging, setIsDragging] = useState(false);

	const addFiles = (added: FileList | null) => {
		if (!added || isDisabled) return;
		onFilesChange(withAddedFiles(files, [...added]));
	};

	const dropFiles = (event: DragEvent<HTMLFieldSetElement>) => {
		event.preventDefault();
		setIsDragging(false);
		addFiles(event.dataTransfer.files);
	};

	return (
		<div className="field">
			<fieldset
				className="drop-zone"
				disabled={isDisabled}
				data-dragging={isDragging || undefined}
				onDragOver={(event) => {
					event.preventDefault();
					setIsDragging(!isDisabled);
				}}
				onDragLeave={() => setIsDragging(false)}
				onDrop={dropFiles}
			>
				<legend className="drop-zone-title">Drop documents here</legend>
				<p className="hint">
					PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, CSV, HTML, Markdown
					and text. Up to {MAX_FILES} files, {fileSizeLabel(MAX_FILE_BYTES)}{" "}
					each and {fileSizeLabel(MAX_TOTAL_BYTES)} in total.
				</p>
				<p className="hint">{UPLOAD_LIMITATION_NOTE}</p>
				<input
					ref={fileInput}
					type="file"
					multiple
					accept={ACCEPT_ATTRIBUTE}
					hidden
					onChange={(event) => {
						addFiles(event.currentTarget.files);
						event.currentTarget.value = "";
					}}
				/>
				<Button
					type="button"
					variant="secondary"
					disabled={isDisabled}
					onClick={() => fileInput.current?.click()}
				>
					Choose files
				</Button>
			</fieldset>
			{files.length > 0 && (
				<ul
					className="selected-files scroll-visible"
					aria-label={`${files.length} selected documents`}
				>
					{files.map((file) => (
						<li key={fileKey(file)} className="selected-file">
							<span className="selected-file-name">{file.name}</span>
							<span className="selected-file-size">
								{fileSizeLabel(file.size)}
							</span>
							<IconButton
								icon={X}
								label={`Remove ${file.name}`}
								disabled={isDisabled}
								onClick={() =>
									onFilesChange(
										files.filter(
											(selected) => fileKey(selected) !== fileKey(file),
										),
									)
								}
							/>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
