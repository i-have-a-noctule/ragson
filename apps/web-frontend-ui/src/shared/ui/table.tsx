import type * as React from "react";
import { cn } from "@/shared/lib/cn";

type TableVariant = "scoreboard" | "funnel" | "matrix";

function Table({
	className,
	containerClassName,
	variant = "scoreboard",
	...props
}: React.ComponentProps<"table"> & {
	containerClassName?: string;
	variant?: TableVariant;
}) {
	return (
		<div
			data-slot="table-container"
			className={cn("table-scroll scroll-visible", containerClassName)}
		>
			<table data-slot="table" className={cn(variant, className)} {...props} />
		</div>
	);
}

function TableHeader(props: React.ComponentProps<"thead">) {
	return <thead data-slot="table-header" {...props} />;
}

function TableBody(props: React.ComponentProps<"tbody">) {
	return <tbody data-slot="table-body" {...props} />;
}

function TableRow(props: React.ComponentProps<"tr">) {
	return <tr data-slot="table-row" {...props} />;
}

function TableHead(props: React.ComponentProps<"th">) {
	return <th data-slot="table-head" {...props} />;
}

function TableCell(props: React.ComponentProps<"td">) {
	return <td data-slot="table-cell" {...props} />;
}

function TableCaption(props: React.ComponentProps<"caption">) {
	return <caption data-slot="table-caption" {...props} />;
}

export {
	Table,
	TableBody,
	TableCaption,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
};
