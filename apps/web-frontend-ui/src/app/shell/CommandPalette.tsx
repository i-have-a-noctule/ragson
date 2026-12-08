import { CornerDownLeft, FlaskConical, Search } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useExperiments } from "@/features/experiments";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime } from "@/shared/lib/format";
import { Loader } from "@/shared/ui/Loader";
import { matchesQuery } from "./command-palette-search";
import { SECTIONS, type SectionInfo } from "./sections";

const ITEM_SELECTOR = "[data-palette-item]";

interface CommandPaletteProps {
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	onSectionChange: (section: SectionInfo) => void;
	onOpenExperiment: (experimentId: string) => void;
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
	onOpenExperiment,
}: CommandPaletteProps) {
	const [query, setQuery] = useState("");
	const list = useRef<HTMLDivElement>(null);
	const experiments = useExperiments();

	useEffect(() => {
		if (isOpen) setQuery("");
	}, [isOpen]);

	const goTo = (section: SectionInfo) => {
		onSectionChange(section);
		onOpenChange(false);
	};
	const openExperiment = (experimentId: string) => {
		onOpenExperiment(experimentId);
		onOpenChange(false);
	};

	const sections = SECTIONS.filter((sectionInfo) =>
		matchesQuery(sectionInfo.label, query),
	);
	const savedExperiments = (experiments.data ?? []).filter((summary) =>
		matchesQuery(summary.name, query),
	);
	const hasNoMatches =
		sections.length + savedExperiments.length === 0 && !experiments.isPending;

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
						Search experiments and sections
					</DialogPrimitive.Title>
					<div className="palette-search">
						<Search aria-hidden="true" />
						<input
							className="palette-input"
							type="text"
							aria-label="Search sections and experiments"
							placeholder="Search sections and experiments"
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
						{experiments.isError && (
							<p className="palette-note">
								{messageOf(
									experiments.error,
									"Could not load the experiments.",
								)}
							</p>
						)}
						{savedExperiments.length > 0 && (
							<section className="palette-group" aria-label="Experiments">
								<p className="palette-group-label">Experiments</p>
								{savedExperiments.map((summary) => (
									<button
										key={summary.experiment_id}
										type="button"
										className="palette-item"
										data-palette-item
										onClick={() => openExperiment(summary.experiment_id)}
									>
										<FlaskConical aria-hidden="true" />
										<span className="palette-item-label">{summary.name}</span>
										<span className="palette-item-meta">
											{formatDateTime(summary.created_at)}
										</span>
									</button>
								))}
							</section>
						)}
						{experiments.isPending && (
							<Loader
								size="inline"
								motion="trace"
								label="Loading experiments"
							/>
						)}
						{hasNoMatches && (
							<p className="palette-note">
								Nothing matches “{query.trim()}”. Try a section name or a word
								from an experiment name.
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
