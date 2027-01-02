import { useState } from "react";
import { type ParameterSpec, SEARCH_MODE_SCENES } from "@/features/strategies";
import { CompactField } from "@/shared/ui/CompactSetting";
import { LoopScene } from "@/shared/ui/explainer/LoopScene";
import { SearchIcon } from "@/shared/ui/icons";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

interface SearchModeSelectProps {
	id: string;
	spec: ParameterSpec;
	value: string;
	isChanged: boolean;
	onValueChange: (value: string) => void;
}

/** Who searches for one contender: the menu plays the mode under the pointer or the keyboard. */
export function SearchModeSelect({
	id,
	spec,
	value,
	isChanged,
	onValueChange,
}: SearchModeSelectProps) {
	const [highlighted, setHighlighted] = useState<string | null>(null);
	const scene = SEARCH_MODE_SCENES.get(highlighted ?? value);
	return (
		<CompactField
			id={id}
			label={spec.title}
			icon={SearchIcon}
			guidance={spec.description}
			isChanged={isChanged}
		>
			<Select
				value={value}
				onValueChange={onValueChange}
				onOpenChange={(isOpen) => {
					if (!isOpen) setHighlighted(null);
				}}
			>
				<SelectTrigger id={id} className="contender-select">
					<SelectValue />
				</SelectTrigger>
				<SelectContent className="search-mode-menu" collisionPadding={12}>
					<SelectGroup>
						{(spec.options ?? []).map((option) => (
							<SelectItem
								key={option.value}
								value={option.value}
								description={option.description}
								// Radix focuses the item under the pointer, so this also follows the mouse.
								onFocus={() => setHighlighted(option.value)}
							>
								{option.label}
							</SelectItem>
						))}
					</SelectGroup>
					{scene && (
						<div className="search-mode-preview" aria-hidden="true">
							<LoopScene scene={scene} label="" />
						</div>
					)}
				</SelectContent>
			</Select>
		</CompactField>
	);
}
