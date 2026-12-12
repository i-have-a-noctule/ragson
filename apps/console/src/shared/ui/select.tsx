import { Select as SelectPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/cn";
import { CheckIcon, ChevronDownIcon } from "@/shared/ui/icons";

const SELECT_GAP_PX = 4;

function Select({
	...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
	return <SelectPrimitive.Root data-slot="select" {...props} />;
}

function SelectValue({
	...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
	return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
	className,
	children,
	...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
	return (
		<SelectPrimitive.Trigger
			data-slot="select-trigger"
			className={cn("select-input select-trigger", className)}
			{...props}
		>
			<span className="select-trigger-value">{children}</span>
			<SelectPrimitive.Icon asChild>
				<ChevronDownIcon className="select-trigger-icon" aria-hidden="true" />
			</SelectPrimitive.Icon>
		</SelectPrimitive.Trigger>
	);
}

function SelectContent({
	className,
	children,
	sideOffset = SELECT_GAP_PX,
	...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
	return (
		<SelectPrimitive.Portal>
			<SelectPrimitive.Content
				data-slot="select-content"
				position="popper"
				sideOffset={sideOffset}
				className={cn("floating-menu select-content", className)}
				{...props}
			>
				<SelectPrimitive.Viewport className="select-viewport">
					{children}
				</SelectPrimitive.Viewport>
			</SelectPrimitive.Content>
		</SelectPrimitive.Portal>
	);
}

function SelectGroup({
	className,
	...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
	return (
		<SelectPrimitive.Group
			data-slot="select-group"
			className={cn("menu-group", className)}
			{...props}
		/>
	);
}

function SelectLabel({
	className,
	...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
	return (
		<SelectPrimitive.Label
			data-slot="select-label"
			className={cn("menu-group-label", className)}
			{...props}
		/>
	);
}

// The description shows only in the list: the trigger repeats the ItemText alone.
function SelectItem({
	className,
	children,
	description,
	...props
}: React.ComponentProps<typeof SelectPrimitive.Item> & {
	description?: React.ReactNode;
}) {
	return (
		<SelectPrimitive.Item
			data-slot="select-item"
			className={cn("menu-item", className)}
			{...props}
		>
			{description ? (
				<span className="menu-item-text">
					<SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
					<span className="menu-item-description">{description}</span>
				</span>
			) : (
				<SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
			)}
			<SelectPrimitive.ItemIndicator className="menu-item-check">
				<CheckIcon aria-hidden="true" />
			</SelectPrimitive.ItemIndicator>
		</SelectPrimitive.Item>
	);
}

export {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
};
