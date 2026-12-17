import { getContext } from "svelte";

/** The context in which `<Drawer>` gives itself to the pages inside. */
export const DRAWER = Symbol.for("sveltynx:drawer");

export function getDrawer(): { open: boolean } {
	const drawer = getContext<{ open: boolean } | undefined>(DRAWER);
	if (!drawer) throw new Error("There is no <Drawer> around this component");
	return drawer;
}
