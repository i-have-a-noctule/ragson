import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ReactNode } from "react";

interface SideDrawerProps {
	isOpen: boolean;
	title: ReactNode;
	isWide?: boolean;
	onClose: () => void;
	children: ReactNode;
}

export function SideDrawer({
	isOpen,
	title,
	isWide = false,
	onClose,
	children,
}: SideDrawerProps) {
	return (
		<DialogPrimitive.Root
			open={isOpen}
			onOpenChange={(open) => !open && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					className={isWide ? "drawer drawer-wide" : "drawer"}
					aria-describedby={undefined}
				>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">
								{title}
							</DialogPrimitive.Title>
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
