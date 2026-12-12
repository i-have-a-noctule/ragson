export function toggled<Member>(
	members: Iterable<Member>,
	member: Member,
	isSelected: boolean,
): Member[] {
	const nextMembers = new Set(members);
	if (isSelected) nextMembers.add(member);
	else nextMembers.delete(member);
	return [...nextMembers];
}
