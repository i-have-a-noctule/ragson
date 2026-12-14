import { useNavigate } from "@tanstack/react-router";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useExperiments } from "@/features/experiments";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { useTestsets } from "@/features/testsets";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import {
	CornerDownLeftIcon,
	DatabaseIcon,
	FlaskIcon,
	type IconComponent,
	LayersIcon,
	PlusIcon,
	SearchIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { matchesQuery } from "./command-palette-search";
import { SECTIONS, type SectionInfo } from "./sections";

const ITEM_SELECTOR = "[data-palette-item]";

const ACTIONS = [
	{ label: "New experiment", path: "/experiments/new" },
	{ label: "New knowledge base", path: "/knowledge-bases/new" },
	{ label: "New test set", path: "/testsets/new" },
] as const;

interface PaletteItemProps {
	icon: IconComponent;
	label: string;
	meta?: string;
	onChoose: () => void;
}

function PaletteItem({ icon: Icon, label, meta, onChoose }: PaletteItemProps) {
	return (
		<button
			type="button"
			className="palette-item"
			data-palette-item
			onClick={onChoose}
		>
			<Icon aria-hidden="true" />
			<span className="palette-item-label">{label}</span>
			{meta && <span className="palette-item-meta">{meta}</span>}
		</button>
	);
}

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

	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const testsets = useTestsets();
	const openPath = (path: (typeof ACTIONS)[number]["path"]) => {
		void navigate({ to: path });
		onOpenChange(false);
	};
	const openKnowledgeBase = (knowledgeBaseId: string) => {
		void navigate({
			to: "/knowledge-bases/$knowledgeBaseId",
			params: { knowledgeBaseId },
		});
		onOpenChange(false);
	};
	const openTestset = (testsetId: string) => {
		void navigate({ to: "/testsets/$testsetId", params: { testsetId } });
		onOpenChange(false);
	};

	const actions = ACTIONS.filter((action) => matchesQuery(action.label, query));
	const sections = SECTIONS.filter((sectionInfo) =>
		matchesQuery(sectionInfo.label, query),
	);
	const savedExperiments = (experiments.data ?? []).filter((summary) =>
		matchesQuery(summary.name, query),
	);
	const savedKnowledgeBases = (knowledgeBases.data ?? []).filter(
		(knowledgeBase) => matchesQuery(displayNameOf(knowledgeBase), query),
	);
	const savedTestsets = (testsets.data ?? []).filter((testset) =>
		matchesQuery(testset.name, query),
	);
	const isLoading =
		experiments.isPending || knowledgeBases.isPending || testsets.isPending;
	const hasNoMatches =
		actions.length +
			sections.length +
			savedExperiments.length +
			savedKnowledgeBases.length +
			savedTestsets.length ===
			0 && !isLoading;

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
						Search actions, sections and records
					</DialogPrimitive.Title>
					<div className="palette-search">
						<SearchIcon aria-hidden="true" />
						<input
							className="palette-input"
							type="text"
							aria-label="Search actions, sections and records"
							placeholder="Search actions, sections and records"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							onKeyDown={handleInputKeyDown}
						/>
						<kbd>esc</kbd>
					</div>
					<div ref={list} className="palette-list">
						{actions.length > 0 && (
							<section className="palette-group" aria-label="Actions">
								<p className="palette-group-label">Actions</p>
								{actions.map((action) => (
									<PaletteItem
										key={action.path}
										icon={PlusIcon}
										label={action.label}
										onChoose={() => openPath(action.path)}
									/>
								))}
							</section>
						)}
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
									<PaletteItem
										key={summary.experiment_id}
										icon={FlaskIcon}
										label={summary.name}
										meta={formatDateTime(summary.created_at)}
										onChoose={() => openExperiment(summary.experiment_id)}
									/>
								))}
							</section>
						)}
						{savedKnowledgeBases.length > 0 && (
							<section className="palette-group" aria-label="Knowledge bases">
								<p className="palette-group-label">Knowledge bases</p>
								{savedKnowledgeBases.map((knowledgeBase) => (
									<PaletteItem
										key={knowledgeBase.id}
										icon={LayersIcon}
										label={displayNameOf(knowledgeBase)}
										meta={knowledgeBase.id}
										onChoose={() => openKnowledgeBase(knowledgeBase.id)}
									/>
								))}
							</section>
						)}
						{savedTestsets.length > 0 && (
							<section className="palette-group" aria-label="Test sets">
								<p className="palette-group-label">Test sets</p>
								{savedTestsets.map((testset) => (
									<PaletteItem
										key={testset.testset_id}
										icon={DatabaseIcon}
										label={testset.name}
										meta={`${formatInt(testset.case_count)} ${testset.case_count === 1 ? "case" : "cases"}`}
										onChoose={() => openTestset(testset.testset_id)}
									/>
								))}
							</section>
						)}
						{isLoading && (
							<Loader size="inline" motion="trace" label="Loading records" />
						)}
						{hasNoMatches && (
							<p className="palette-note">
								Nothing matches “{query.trim()}”. Try an action, a section name
								or a word from a record name.
							</p>
						)}
					</div>
					<div className="palette-footer" aria-hidden="true">
						<span>
							<kbd>↑</kbd> <kbd>↓</kbd> move
						</span>
						<span>
							<kbd>
								<CornerDownLeftIcon />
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
