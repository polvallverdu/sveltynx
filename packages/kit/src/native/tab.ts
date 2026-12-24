/** The context that tells the screens inside `<Tabs>` which tab they are in. */
export const TAB = Symbol.for("sveltynx:tab");
/** The context with the entry of the screen that something is on. */
export const SCREEN = Symbol.for("sveltynx:screen");

interface BarItem {
	href: string;
	label: string;
	systemImage?: string;
	iconPath?: string | readonly string[];
}

/** The tabs as UIKit's bar takes them. As in `Icon`, a line that starts with `m` starts from the corner. */
export const barItems = (items: readonly BarItem[]) =>
	items.map(({ href, label, systemImage, iconPath }) => ({
		href,
		label,
		systemImage,
		iconPath:
			iconPath == null
				? undefined
				: [iconPath]
						.flat()
						.map((line) => `M0 0${line}`)
						.join(""),
	}));
