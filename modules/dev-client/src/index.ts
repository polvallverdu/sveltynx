import { nativeModule } from "sveltynx/module";
import type { ExpoDevMenuItem } from "./types.js";

export type * from "./types.js";

// The debug build has it. A release build does not, so these do nothing there, as in Expo.
const menu = nativeModule("DevMenu");

/** Whether the app is a development build, with the launcher and the developer menu. */
export function isDevelopmentBuild(): boolean {
	return menu.isAvailable;
}

/** Opens the developer menu. */
export function openMenu(): void {
	void menu.callAsync("openMenu");
}

/** Closes the developer menu. */
export function hideMenu(): void {
	void menu.callAsync("closeMenu");
}

/** Closes the developer menu. */
export function closeMenu(): void {
	void menu.callAsync("closeMenu");
}

let handlers = new Map<string, () => void>();
let listening = false;

/** The page's own items at the end of the developer menu. Each call replaces those of the last. */
export async function registerDevMenuItems(items: ExpoDevMenuItem[]): Promise<void> {
	if (!menu.isAvailable) return;
	handlers = new Map(items.map((item) => [item.name, item.callback]));
	if (!listening) {
		listening = true;
		menu.on<string>("registeredCallbackFired", (name) => handlers.get(name)?.());
	}
	await menu.callAsync(
		"addDevMenuCallbacks",
		items.map(({ name, shouldCollapse }) => ({ name, shouldCollapse: shouldCollapse ?? false })),
	);
}
