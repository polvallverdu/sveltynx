import { nativeModule } from "sveltynx/module";
import { findElement, flush, setFlushListener } from "sveltynx/renderer";

const screens = nativeModule("Screens");
/** What was told to have a view of its own. */
const own = new WeakSet();

/**
 * Lynx puts what is `position: fixed` over the whole app, where nothing says which page it is from.
 * The phone's half asks, and lets it come and go with the screen of that page. What is in the
 * outermost layout stays over all pages.
 */
function pin() {
	let needsUpdate = false;
	for (const id of screens.call("loose")) {
		const element = findElement(id);
		const screen = element?.closest("native-screen");
		if (!screen) continue;
		// It needs a view of its own, where Lynx may draw it into the one around it.
		if (!own.has(element)) __SetAttribute(element.native, "flatten", false);
		const isPinned = screens.call("pin", id, __GetElementUniqueID(screen.native));
		needsUpdate ||= !isPinned && !own.has(element);
		own.add(element);
	}
	if (needsUpdate) flush();
}

export function pinToScreens() {
	if (screens.isAvailable) setFlushListener(pin);
}
