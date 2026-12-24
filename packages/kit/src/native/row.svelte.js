/** The elements of one row of a `<List>`. They show one item, and later another. */
export class Row {
	item = $state.raw();
	index = $state(0);
	key = $state("");
	/** Goes up when its elements are to be made again. */
	round = $state(0);
	node = null;
	/** The key of what its elements show. Behind `key` while they wait for something. */
	drawn = "";
}
