import { ArrowLeft, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useRef } from "react";
import { Button } from "@/shared/ui/button";

/** A drawer opened from another drawer goes back to it, one step, instead of closing both. */
export interface DrawerBack {
	label: string;
	onBack: () => void;
}

interface SideDrawerProps {
	isOpen: boolean;
	title: ReactNode;
	description?: ReactNode;
	back?: DrawerBack;
	isWide?: boolean;
	onClose: () => void;
	children: ReactNode;
}

export function SideDrawer({
	isOpen,
	title,
	description,
	back,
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
								{back && (
									<Button
										type="button"
										variant="quiet"
										className="back-link"
										onClick={back.onBack}
									>
										<ArrowLeft size={14} aria-hidden="true" />
										{back.label}
									</Button>
								)}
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
								<X aria-hidden="true" />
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
