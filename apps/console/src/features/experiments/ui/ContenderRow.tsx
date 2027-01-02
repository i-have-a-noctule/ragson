import type { TabularStrategy } from "@/features/knowledge-bases";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ChevronDownIcon,
	ChevronUpIcon,
	FlagIcon,
	GitBranchIcon,
	RotateCcwIcon,
	XIcon,
} from "@/shared/ui/icons";
import {
	changedSettingCount,
	contenderParameterErrors,
	contenderTitle,
	searchModeLabelOf,
	withDefaults,
} from "../model/contender-draft";
import { markerAt } from "../model/contender-labels";
import {
	ContenderSettings,
	type ContenderSettingsProps,
} from "./ContenderSettings";
import { ContenderTools } from "./ContenderTools";

interface ContenderRowProps extends ContenderSettingsProps {
	tableHandling: TabularStrategy | null;
	modelsWithoutTools: ReadonlySet<string>;
	canRemove: boolean;
	isExpanded: boolean;
	onToggle: () => void;
	onMakeBaseline: () => void;
	onDuplicate: () => void;
	onRemove: () => void;
}

/** One contender as one line that says what it changes; the row opens its settings. */
export function ContenderRow({
	tableHandling,
	modelsWithoutTools,
	canRemove,
	isExpanded,
	onToggle,
	onMakeBaseline,
	onDuplicate,
	onRemove,
	...settings
}: ContenderRowProps) {
	const { position, contender, catalog, onChange } = settings;
	const title = contenderTitle(contender, catalog);
	const isBaseline = position === 0;
	const changedCount = changedSettingCount(contender);
	const errors = contenderParameterErrors(contender, catalog);
	const searchModeLabel = searchModeLabelOf(contender, catalog);
	return (
		<li
			className="contender-row"
			data-expanded={isExpanded || undefined}
			aria-label={`${title}${isBaseline ? ", the baseline" : ""}`}
		>
			<div className="contender-head">
				<button
					type="button"
					className="contender-toggle"
					aria-expanded={isExpanded}
					aria-controls={`${contender.contenderId}-settings`}
					onClick={onToggle}
				>
					{isExpanded ? (
						<ChevronUpIcon size={16} aria-hidden="true" />
					) : (
						<ChevronDownIcon size={16} aria-hidden="true" />
					)}
					<span className="contender-name">
						<span aria-hidden="true">{markerAt(position)} </span>
						{title}
					</span>
				</button>
				{searchModeLabel && <span className="tag">{searchModeLabel}</span>}
				{isBaseline && (
					<span className="tag">
						<FlagIcon size={12} aria-hidden="true" />
						Baseline
					</span>
				)}
				{changedCount > 0 && (
					<span className="tag tag-changed">{changedCount} changed</span>
				)}
				<span className="contender-actions">
					{!isBaseline && (
						<IconButton
							icon={FlagIcon}
							label="Set as baseline"
							onClick={onMakeBaseline}
						/>
					)}
					<IconButton
						icon={RotateCcwIcon}
						label="Restore the defaults"
						disabled={changedCount === 0}
						onClick={() => onChange(withDefaults(contender))}
					/>
					<IconButton
						icon={GitBranchIcon}
						label="Branch contender"
						onClick={onDuplicate}
					/>
					<IconButton
						icon={XIcon}
						label="Remove contender"
						disabled={!canRemove}
						onClick={onRemove}
					/>
				</span>
			</div>
			{isExpanded && <ContenderSettings {...settings} />}
			{catalog && (
				<ContenderTools
					contender={contender}
					catalog={catalog}
					knowledgeBaseId={settings.knowledgeBaseId}
					tableHandling={tableHandling}
					modelsWithoutTools={modelsWithoutTools}
				/>
			)}
			{!isExpanded && Object.keys(errors).length > 0 && (
				<p className="field-error contender-collapsed-error">
					{Object.values(errors)[0]}{" "}
					<Button type="button" variant="text" onClick={onToggle}>
						<ChevronDownIcon size={14} aria-hidden="true" />
						Open its settings
					</Button>
				</p>
			)}
		</li>
	);
}
