import type { ReactNode } from "react";

export interface InventoryItem {
	id: string;
	label: string;
	marker: ReactNode;
	tag?: string;
}

export interface InventoryGroup {
	id: string;
	label: string;
	items: InventoryItem[];
	emptyNote?: string;
}

interface ResourceInventoryProps {
	label: string;
	groups: InventoryGroup[];
	selectedId: string | null;
	onSelect: (id: string) => void;
	footer?: ReactNode;
}

export function ResourceInventory({
	label,
	groups,
	selectedId,
	onSelect,
	footer,
}: ResourceInventoryProps) {
	return (
		<nav className="resource-inventory" aria-label={label}>
			{groups.map((group) => (
				<section
					key={group.id}
					className="inventory-group"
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
									onClick={() => onSelect(item.id)}
								>
									{item.marker}
									<span className="inventory-item-label">{item.label}</span>
									{item.tag && <span className="index-chip">{item.tag}</span>}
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
