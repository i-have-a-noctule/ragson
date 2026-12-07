import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { categoryChoices, NO_CATEGORY } from "../model/case-grid";
import { categoryLabel } from "../model/query-types";

/** The query type of a case: None, the known query types, and the case's own category when it is another one. */
export function CategorySelect({
	id,
	value,
	label,
	placeholder,
	disabled,
	onChange,
}: {
	id?: string;
	value: string;
	label: string;
	placeholder?: string;
	disabled?: boolean;
	onChange: (value: string) => void;
}) {
	return (
		<Select value={value} disabled={disabled} onValueChange={onChange}>
			<SelectTrigger id={id} aria-label={label}>
				<SelectValue placeholder={placeholder} />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value={NO_CATEGORY}>None</SelectItem>
				{categoryChoices(value === NO_CATEGORY ? null : value).map(
					(category) => (
						<SelectItem key={category} value={category}>
							{categoryLabel(category)}
						</SelectItem>
					),
				)}
			</SelectContent>
		</Select>
	);
}
