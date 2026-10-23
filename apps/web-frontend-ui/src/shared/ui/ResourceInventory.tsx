import type { ReactNode } from "react";

export interface InventoryItem {
	id: string;
	label: string;
	marker: ReactNode;
	tag?: string;
	tagTone?: "active";
	disabled?: boolean;
	title?: string;
}

export interface InventoryGroup {
	id: string;
	label: string;
	items: InventoryItem[];
	emptyNote?: string;
	tone?: "available";
}

interface ResourceInventoryProps {
	label: string;
	groups: InventoryGroup[];
	selectedId: string | null;
	onSelect: (id: string) => void;
	header?: ReactNode;
	footer?: ReactNode;
}

export function ResourceInventory({
	label,
	groups,
	selectedId,
	onSelect,
	header,
	footer,
}: ResourceInventoryProps) {
	return (
		<nav className="resource-inventory" aria-label={label}>
			{header && <div className="inventory-header">{header}</div>}
			{groups.map((group) => (
				<section
					key={group.id}
					className="inventory-group"
					data-tone={group.tone}
					aria-labelledby={`inventory-${group.id}`}
				>
					<h2 className="inventory-group-title" id={`inventory-${group.id}`}>
						{group.label}
					</h2>
					{group.items.length === 0 && group.emptyNote && (
						<p className="hint inventory-empty">{group.emptyNote}</p>
					)}
					<ul className="inventory-items">
						{group.items.map((item) => (
							<li key={item.id}>
								<button
									type="button"
									className="inventory-item"
									aria-current={item.id === selectedId ? "true" : undefined}
									disabled={item.disabled}
									title={item.title}
									onClick={() => onSelect(item.id)}
								>
									{item.marker}
									<span className="inventory-item-label">{item.label}</span>
									{item.tag && (
										<span className="index-chip" data-tone={item.tagTone}>
											{item.tag}
										</span>
									)}
								</button>
							</li>
						))}
					</ul>
				</section>
			))}
			{footer}
		</nav>
	);
}
