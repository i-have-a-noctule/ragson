import { CornerDownLeft, History, Search } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { recentOpenableRuns, useExecutions } from "@/features/history";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime } from "@/shared/lib/format";
import { matchesQuery } from "./command-palette-search";
import { SECTIONS, type SectionInfo } from "./sections";

const ITEM_SELECTOR = "[data-palette-item]";

interface CommandPaletteProps {
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	onSectionChange: (section: SectionInfo) => void;
	onOpenExecution: (executionId: string) => void;
}

function moveFocus(list: HTMLElement | null, offset: number): void {
	const items = [...(list?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [])];
	if (items.length === 0) return;
	const currentPosition =
		document.activeElement instanceof HTMLElement
			? items.indexOf(document.activeElement)
			: -1;
	const nextPosition =
		currentPosition === -1
			? offset > 0
				? 0
				: items.length - 1
			: currentPosition + offset;
	items[Math.max(0, Math.min(nextPosition, items.length - 1))].focus();
}

export function CommandPalette({
	isOpen,
	onOpenChange,
	onSectionChange,
	onOpenExecution,
}: CommandPaletteProps) {
	const [query, setQuery] = useState("");
	const list = useRef<HTMLDivElement>(null);
	const executions = useExecutions(isOpen);
	const recentRuns = executions.data ? recentOpenableRuns(executions.data) : [];

	useEffect(() => {
		if (isOpen) setQuery("");
	}, [isOpen]);

	const goTo = (section: SectionInfo) => {
		onSectionChange(section);
		onOpenChange(false);
	};
	const openRun = (executionId: string) => {
		onOpenExecution(executionId);
		onOpenChange(false);
	};

	const sections = SECTIONS.filter((sectionInfo) =>
		matchesQuery(sectionInfo.label, query),
	);
	const runs = recentRuns.filter((summary) =>
		matchesQuery(summary.question, query),
	);
	const hasNoMatches =
		sections.length + runs.length === 0 && !executions.isPending;

	const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			moveFocus(list.current, 1);
		}
		if (event.key === "Enter") {
			event.preventDefault();
			list.current?.querySelector<HTMLElement>(ITEM_SELECTOR)?.click();
		}
	};
	const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const isFromSearchInput = event.target instanceof HTMLInputElement;
		if (isFromSearchInput) return;
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			moveFocus(list.current, event.key === "ArrowDown" ? 1 : -1);
		}
	};

	return (
		<DialogPrimitive.Root open={isOpen} onOpenChange={onOpenChange}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="palette-backdrop" />
				<DialogPrimitive.Content
					className="palette"
					aria-describedby={undefined}
					onKeyDown={handleListKeyDown}
				>
					<DialogPrimitive.Title className="sr-only">
						Search runs and settings
					</DialogPrimitive.Title>
					<div className="palette-search">
						<Search aria-hidden="true" />
						<input
							className="palette-input"
							type="text"
							aria-label="Search sections and saved runs"
							placeholder="Search sections and saved runs"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							onKeyDown={handleInputKeyDown}
						/>
						<kbd>esc</kbd>
					</div>
					<div ref={list} className="palette-list">
						{sections.length > 0 && (
							<section className="palette-group" aria-label="Go to">
								<p className="palette-group-label">Go to</p>
								{sections.map((sectionInfo) => (
									<button
										key={sectionInfo.path}
										type="button"
										className="palette-item"
										data-palette-item
										onClick={() => goTo(sectionInfo)}
									>
										<sectionInfo.Icon aria-hidden="true" />
										<span className="palette-item-label">
											{sectionInfo.label}
										</span>
										<kbd>{sectionInfo.shortcutKey}</kbd>
									</button>
								))}
							</section>
						)}
						{executions.isError && (
							<p className="palette-note">
								{messageOf(executions.error, "Could not load the saved runs.")}
							</p>
						)}
						{runs.length > 0 && (
							<section className="palette-group" aria-label="Saved runs">
								<p className="palette-group-label">Saved runs</p>
								{runs.map((summary) => (
									<button
										key={summary.execution_id}
										type="button"
										className="palette-item"
										data-palette-item
										onClick={() => openRun(summary.execution_id)}
									>
										<History aria-hidden="true" />
										<span className="palette-item-label">
											{summary.question}
										</span>
										<span className="palette-item-meta">
											{formatDateTime(summary.created_at)}
										</span>
									</button>
								))}
							</section>
						)}
						{executions.isPending && (
							<span className="skeleton palette-skeleton" aria-hidden="true" />
						)}
						{hasNoMatches && (
							<p className="palette-note">
								Nothing matches “{query.trim()}”. Try a section name or a word
								from a saved question.
							</p>
						)}
					</div>
					<div className="palette-footer" aria-hidden="true">
						<span>
							<kbd>↑</kbd> <kbd>↓</kbd> move
						</span>
						<span>
							<kbd>
								<CornerDownLeft />
							</kbd>{" "}
							choose
						</span>
						<span>
							<kbd>esc</kbd> close
						</span>
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
