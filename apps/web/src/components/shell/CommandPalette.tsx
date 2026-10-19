import { Check, CornerDownLeft, History, Search } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { listExecutions, messageOf } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { AppSection } from '@/lib/run/schemas';
import type { ExecutionSummary, StrategyName } from '@/lib/schemas';
import { STRATEGIES, type UnavailableStrategies } from '@/lib/strategies';
import { SECTIONS } from './sections';

const MAX_RECENT_RUNS = 6;
const ITEM_SELECTOR = '[data-palette-item]';
const OPENABLE_KINDS = new Set(['batch', 'single']);

type RecentRuns = { status: 'loading' } | { status: 'ready'; runs: ExecutionSummary[] } | { status: 'failed'; message: string };

interface CommandPaletteProps {
	isOpen: boolean;
	selectedStrategies: ReadonlySet<StrategyName>;
	unavailableStrategies: UnavailableStrategies;
	onOpenChange: (isOpen: boolean) => void;
	onSectionChange: (section: AppSection) => void;
	onStrategyToggle: (strategy: StrategyName, isSelected: boolean) => void;
	onOpenExecution: (executionId: string) => void;
}

const matches = (text: string, query: string) => text.toLowerCase().includes(query.trim().toLowerCase());

function moveFocus(list: HTMLElement | null, offset: number): void {
	const items = [...(list?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [])];
	if (items.length === 0) return;
	const currentPosition = items.indexOf(document.activeElement as HTMLElement);
	const nextPosition = currentPosition === -1 ? (offset > 0 ? 0 : items.length - 1) : currentPosition + offset;
	items[Math.max(0, Math.min(nextPosition, items.length - 1))].focus();
}

function useRecentRuns(isOpen: boolean): RecentRuns {
	const [recentRuns, setRecentRuns] = useState<RecentRuns>({ status: 'loading' });
	useEffect(() => {
		if (!isOpen) return;
		let isCurrent = true;
		setRecentRuns({ status: 'loading' });
		listExecutions()
			.then((summaries) => {
				const openable = summaries.filter((summary) => OPENABLE_KINDS.has(summary.kind)).slice(0, MAX_RECENT_RUNS);
				if (isCurrent) setRecentRuns({ status: 'ready', runs: openable });
			})
			.catch((error: unknown) => {
				if (isCurrent) setRecentRuns({ status: 'failed', message: messageOf(error, 'Could not load the saved runs.') });
			});
		return () => {
			isCurrent = false;
		};
	}, [isOpen]);
	return recentRuns;
}

export function CommandPalette({
	isOpen,
	selectedStrategies,
	unavailableStrategies,
	onOpenChange,
	onSectionChange,
	onStrategyToggle,
	onOpenExecution,
}: CommandPaletteProps) {
	const [query, setQuery] = useState('');
	const list = useRef<HTMLDivElement>(null);
	const recentRuns = useRecentRuns(isOpen);

	useEffect(() => {
		if (isOpen) setQuery('');
	}, [isOpen]);

	const goTo = (section: AppSection) => {
		onSectionChange(section);
		onOpenChange(false);
	};
	const openRun = (executionId: string) => {
		onOpenExecution(executionId);
		onOpenChange(false);
	};

	const sections = SECTIONS.filter((sectionInfo) => matches(sectionInfo.label, query));
	const strategies = STRATEGIES.filter((strategy) => matches(`${strategy.label} ${strategy.pipeline}`, query));
	const runs = recentRuns.status === 'ready' ? recentRuns.runs.filter((summary) => matches(summary.question, query)) : [];
	const hasNoMatches = sections.length + strategies.length + runs.length === 0 && recentRuns.status !== 'loading';

	const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			moveFocus(list.current, 1);
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			list.current?.querySelector<HTMLElement>(ITEM_SELECTOR)?.click();
		}
	};
	const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			moveFocus(list.current, event.key === 'ArrowDown' ? 1 : -1);
		}
	};

	return (
		<DialogPrimitive.Root open={isOpen} onOpenChange={onOpenChange}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="palette-backdrop" />
				<DialogPrimitive.Content className="palette" aria-describedby={undefined}>
					<DialogPrimitive.Title className="sr-only">Search runs and settings</DialogPrimitive.Title>
					<div className="palette-search">
						<Search aria-hidden="true" />
						<input
							className="palette-input"
							type="text"
							autoFocus
							aria-label="Search sections, architectures and saved runs"
							placeholder="Search sections, architectures and saved runs"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							onKeyDown={handleInputKeyDown}
						/>
						<kbd>esc</kbd>
					</div>
					<div ref={list} className="palette-list" onKeyDown={handleListKeyDown}>
						{sections.length > 0 && (
							<section className="palette-group" aria-label="Go to">
								<p className="palette-group-label">Go to</p>
								{sections.map((sectionInfo) => (
									<button key={sectionInfo.id} type="button" className="palette-item" data-palette-item onClick={() => goTo(sectionInfo.id)}>
										<sectionInfo.Icon aria-hidden="true" />
										<span className="palette-item-label">{sectionInfo.label}</span>
										<kbd>{sectionInfo.shortcutKey}</kbd>
									</button>
								))}
							</section>
						)}
						{strategies.length > 0 && (
							<section className="palette-group" aria-label="Architectures in the next run">
								<p className="palette-group-label">Architectures in the next run</p>
								{strategies.map((strategy) => {
									const isSelected = selectedStrategies.has(strategy.id);
									const unavailableReason = unavailableStrategies.get(strategy.id);
									return (
										<button
											key={strategy.id}
											type="button"
											className="palette-item"
											data-palette-item
											aria-pressed={isSelected}
											disabled={unavailableReason !== undefined}
											title={unavailableReason}
											onClick={() => onStrategyToggle(strategy.id, !isSelected)}
										>
											<span className="check-box" aria-hidden="true">
												<Check strokeWidth={3} />
											</span>
											<span className="palette-item-label">{strategy.label}</span>
											<span className="palette-item-meta">{strategy.pipeline}</span>
										</button>
									);
								})}
							</section>
						)}
						{recentRuns.status === 'failed' && <p className="palette-note">{recentRuns.message}</p>}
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
										<span className="palette-item-label">{summary.question}</span>
										<span className="palette-item-meta">{formatDateTime(summary.created_at)}</span>
									</button>
								))}
							</section>
						)}
						{recentRuns.status === 'loading' && <span className="skeleton palette-skeleton" aria-hidden="true" />}
						{hasNoMatches && (
							<p className="palette-note">Nothing matches “{query.trim()}”. Try an architecture name or a word from a saved question.</p>
						)}
					</div>
					<div className="palette-footer" aria-hidden="true">
						<span>
							<kbd>↑</kbd> <kbd>↓</kbd> move
						</span>
						<span>
							<kbd>
								<CornerDownLeft />
							</kbd>{' '}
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
