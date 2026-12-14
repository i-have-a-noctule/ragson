import { type DragEvent, useCallback, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { XIcon } from "@/shared/ui/icons";
import {
	BUNDLE_ARCHIVE_ACCEPT,
	bundleSelectionLabel,
	MAX_BUNDLE_BYTES,
	MAX_BUNDLE_FILES,
} from "../model/bundle-selection";
import { fileSizeLabel } from "../model/upload-limits";

const DIRECTORY_PICKER_ATTRIBUTE = "webkitdirectory";

interface BundleDropZoneProps {
	files: readonly File[];
	isDisabled: boolean;
	onFilesChange: (files: File[]) => void;
}

export function BundleDropZone({
	files,
	isDisabled,
	onFilesChange,
}: BundleDropZoneProps) {
	const [isDragging, setIsDragging] = useState(false);
	const archiveInput = useRef<HTMLInputElement>(null);
	const folderInput = useRef<HTMLInputElement | null>(null);
	// React has no prop for the folder picker, so the attribute is set on the element.
	const attachFolderInput = useCallback((input: HTMLInputElement | null) => {
		input?.setAttribute(DIRECTORY_PICKER_ATTRIBUTE, "");
		folderInput.current = input;
	}, []);

	const replaceFiles = (selected: FileList | null) => {
		if (!selected || selected.length === 0 || isDisabled) return;
		onFilesChange([...selected]);
	};

	const dropFiles = (event: DragEvent<HTMLFieldSetElement>) => {
		event.preventDefault();
		setIsDragging(false);
		replaceFiles(event.dataTransfer.files);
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
				<legend className="drop-zone-title">Drop the bundle .zip here</legend>
				<p className="hint">
					A .zip, or a folder, with index.md at its root (or inside one
					top-level folder) and one Markdown file per concept. Up to{" "}
					{MAX_BUNDLE_FILES} files and {fileSizeLabel(MAX_BUNDLE_BYTES)} in
					total. Files other than Markdown are left out.
				</p>
				<input
					ref={archiveInput}
					type="file"
					accept={BUNDLE_ARCHIVE_ACCEPT}
					hidden
					onChange={(event) => {
						replaceFiles(event.currentTarget.files);
						event.currentTarget.value = "";
					}}
				/>
				<input
					ref={attachFolderInput}
					type="file"
					multiple
					hidden
					onChange={(event) => {
						replaceFiles(event.currentTarget.files);
						event.currentTarget.value = "";
					}}
				/>
				<div className="run-actions">
					<Button
						type="button"
						variant="secondary"
						disabled={isDisabled}
						onClick={() => archiveInput.current?.click()}
					>
						Choose a .zip
					</Button>
					<Button
						type="button"
						variant="quiet"
						disabled={isDisabled}
						onClick={() => folderInput.current?.click()}
					>
						Choose a folder
					</Button>
				</div>
			</fieldset>
			{files.length > 0 && (
				<ul
					className="selected-files scroll-visible"
					aria-label="Selected bundle"
				>
					<li className="selected-file">
						<span className="selected-file-name">
							{bundleSelectionLabel(files)}
						</span>
						<span className="selected-file-size">
							{fileSizeLabel(
								files.reduce((total, file) => total + file.size, 0),
							)}
						</span>
						<Button
							type="button"
							variant="text"
							disabled={isDisabled}
							onClick={() => onFilesChange([])}
						>
							<XIcon size={14} aria-hidden="true" />
							Remove
						</Button>
					</li>
				</ul>
			)}
		</div>
	);
}
