/** The elements of one row of a `<List>`. They show one item, and later another. */
export class Row {
	item = $state.raw();
	index = $state(0);
	key = $state("");
	node = null;
}
