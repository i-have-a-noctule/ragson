import { type DragEvent, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import { XIcon } from "@/shared/ui/icons";
import { UPLOAD_LIMITATION_NOTE } from "../model/conversion-limitations";
import {
	countLabel,
	extensionOf,
	groupByRoute,
	routeCopy,
} from "../model/file-routes";
import type { FileRoute } from "../model/knowledge-base-draft-types";
import {
	ACCEPT_ATTRIBUTE,
	fileSizeLabel,
	MAX_FILE_BYTES,
	MAX_FILES,
	MAX_TOTAL_BYTES,
} from "../model/upload-limits";
import { FileRouteIcon } from "./FileRouteIcon";

const fileKey = (file: File) =>
	`${file.name}:${file.size}:${file.lastModified}`;

function withAddedFiles(current: readonly File[], added: readonly File[]) {
	const knownKeys = new Set(current.map(fileKey));
	return [...current, ...added.filter((file) => !knownKeys.has(fileKey(file)))];
}

interface DocumentDropZoneProps {
	files: readonly File[];
	/** The server's file routes. Until they load, the files are one plain list. */
	routes?: readonly FileRoute[];
	isDisabled: boolean;
	onFilesChange: (files: File[]) => void;
}

export function DocumentDropZone({
	files,
	routes,
	isDisabled,
	onFilesChange,
}: DocumentDropZoneProps) {
	const fileInput = useRef<HTMLInputElement>(null);
	const [isDragging, setIsDragging] = useState(false);

	const removeFile = (removed: File) =>
		onFilesChange(
			files.filter((selected) => fileKey(selected) !== fileKey(removed)),
		);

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
			{files.length > 0 && !routes && (
				<SelectedFiles
					files={files}
					label={`${files.length} selected documents`}
					isDisabled={isDisabled}
					onRemove={removeFile}
				/>
			)}
			{files.length > 0 && routes && (
				<div className="file-route-groups">
					{groupByRoute(files, (file) => file.name, routes).map((group) => {
						const copy = routeCopy(group.route);
						const fileCount = countLabel(group.items.length, "file");
						return (
							<div
								key={group.route}
								className="file-route-group"
								data-route={group.route}
							>
								<p className="file-route-head">
									<span className="file-route-name">
										<FileRouteIcon route={group.route} />
										{copy.label}
									</span>
									<span className="hint">
										{fileCount}. {copy.summary}
									</span>
								</p>
								<SelectedFiles
									files={group.items}
									label={`${copy.label}: ${fileCount}`}
									isDisabled={isDisabled}
									onRemove={removeFile}
								/>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}

interface SelectedFilesProps {
	files: readonly File[];
	label: string;
	isDisabled: boolean;
	onRemove: (file: File) => void;
}

function SelectedFiles({
	files,
	label,
	isDisabled,
	onRemove,
}: SelectedFilesProps) {
	return (
		<ul className="selected-files scroll-visible" aria-label={label}>
			{files.map((file) => (
				<li key={fileKey(file)} className="selected-file">
					<span className="selected-file-name">{file.name}</span>
					{extensionOf(file.name) && (
						<span className="tag selected-file-format">
							{extensionOf(file.name)}
						</span>
					)}
					<span className="selected-file-size">{fileSizeLabel(file.size)}</span>
					<IconButton
						icon={XIcon}
						label={`Remove ${file.name}`}
						disabled={isDisabled}
						onClick={() => onRemove(file)}
					/>
				</li>
			))}
		</ul>
	);
}
