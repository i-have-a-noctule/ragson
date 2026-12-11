import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useRef } from "react";
import { XIcon } from "@/shared/ui/icons";

interface SideDrawerProps {
	isOpen: boolean;
	title: ReactNode;
	description?: ReactNode;
	isWide?: boolean;
	onClose: () => void;
	children: ReactNode;
}

/** Level 3 of the navigation: one short task over a screen. It never opens another drawer or dialog, so it has no Back button. */
export function SideDrawer({
	isOpen,
	title,
	description,
	isWide = false,
	onClose,
	children,
}: SideDrawerProps) {
	const contentRef = useRef<HTMLDivElement>(null);
	return (
		<DialogPrimitive.Root
			open={isOpen}
			onOpenChange={(open) => !open && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					ref={contentRef}
					className={isWide ? "drawer drawer-wide" : "drawer"}
					{...(description ? {} : { "aria-describedby": undefined })}
					tabIndex={-1}
					// Radix focuses the first control, the close button, which then shows its focus ring.
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						contentRef.current?.focus();
					}}
				>
					<div className="drawer-panel">
						<header className="drawer-head">
							<div className="drawer-heading">
								<DialogPrimitive.Title className="drawer-title">
									{title}
								</DialogPrimitive.Title>
								{description && (
									<DialogPrimitive.Description className="hint">
										{description}
									</DialogPrimitive.Description>
								)}
							</div>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<XIcon aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{isOpen && (
							<div className="drawer-body scroll-visible">{children}</div>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
