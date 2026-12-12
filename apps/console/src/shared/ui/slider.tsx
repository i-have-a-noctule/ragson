"use client";

import { Slider as SliderPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "@/shared/lib/cn";

function Slider({
	className,
	defaultValue,
	value,
	min = 0,
	max = 100,
	label,
	...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & { label?: string }) {
	const _values = React.useMemo(
		() =>
			Array.isArray(value)
				? value
				: Array.isArray(defaultValue)
					? defaultValue
					: [min, max],
		[value, defaultValue, min, max],
	);

	return (
		<SliderPrimitive.Root
			data-slot="slider"
			defaultValue={defaultValue}
			value={value}
			min={min}
			max={max}
			className={cn("slider", className)}
			{...props}
		>
			<SliderPrimitive.Track data-slot="slider-track" className="slider-track">
				<SliderPrimitive.Range
					data-slot="slider-range"
					className="slider-range"
				/>
			</SliderPrimitive.Track>
			{Array.from({ length: _values.length }, (_, index) => (
				<SliderPrimitive.Thumb
					data-slot="slider-thumb"
					key={index}
					aria-label={label}
					className="slider-thumb"
				/>
			))}
		</SliderPrimitive.Root>
	);
}

export { Slider };
