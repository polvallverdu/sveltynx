import { getContext, setContext } from "svelte";

const key = Symbol("ui axis");

/** A `Row` or a `Column` says which way it goes, for the `Spacer`s in it. */
export function enterUi(axis) {
	setContext(key, axis);
}

export function axis() {
	return getContext(key) ?? "column";
}
