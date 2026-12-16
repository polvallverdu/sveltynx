export interface ListChange {
	/** Places in the old list. */
	removeAction: number[];
	/** Places in the new list, once the removed rows are gone. */
	insertAction: { position: number; key: string }[];
}

/**
 * What turns the old rows into the new ones. The rows that stay are the longest run that keeps its
 * order, so moving one row moves only that one.
 */
export function listChange(before: readonly string[], after: readonly string[]): ListChange {
	const places = new Map(before.map((key, index) => [key, index]));
	if (places.size !== before.length || new Set(after).size !== after.length) {
		throw new Error("Two rows of a <List> have the same key");
	}
	/** For each length of run, where the one that ends earliest ends. */
	const ends: number[] = [];
	const previous: (number | undefined)[] = [];
	const old = after.map((key) => places.get(key));
	old.forEach((place, index) => {
		if (place === undefined) return;
		let low = 0;
		let high = ends.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if ((old[ends[middle] as number] as number) < place) low = middle + 1;
			else high = middle;
		}
		previous[index] = ends[low - 1];
		ends[low] = index;
	});
	const kept = new Set<number>();
	for (let index = ends.at(-1); index !== undefined; index = previous[index]) kept.add(index);
	const stays = new Set([...kept].map((index) => old[index]));
	return {
		removeAction: before.map((_, index) => index).filter((index) => !stays.has(index)),
		insertAction: after
			.map((key, position) => ({ position, key }))
			.filter(({ position }) => !kept.has(position)),
	};
}
