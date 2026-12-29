import { createSubscriber } from "svelte/reactivity";
import { call } from "../bridge.js";
import { onShellProps, reportError, type ShellProps, startProps } from "../shell.js";

/** The screen, the colors and the edges of the device the app runs on. */
export type ColorScheme = "light" | "dark";
export type ColorSchemeChoice = ColorScheme | "system";

const props: Partial<ShellProps> = { ...startProps() };
let update: (() => void) | undefined;
const subscribe = createSubscriber((changed) => {
	update = changed;
	return () => {
		update = undefined;
	};
});
// An app built before the phone told it is always active. Lynx on iOS can give a boolean as 0 or 1.
const isActive = () => Boolean(props.isActive ?? true);
const activeListeners = new Set<(isActive: boolean) => void>();
onShellProps((fresh) => {
	const was = isActive();
	Object.assign(props, fresh);
	update?.();
	if (isActive() === was) return;
	for (const listener of [...activeListeners]) {
		try {
			listener(!was);
		} catch (error) {
			reportError(error);
		}
	}
});

export const device = {
	/** Platform reported by the host. */
	platform: (startProps().platform ?? "android") as "android" | "ios" | "web" | "desktop",
	/** Whether the app runs on a TV, Android TV or Google TV. It is false on iOS and the web. */
	isTV: startProps().isTV === true,
	/**
	 * Whether the app runs on a headset, Android XR or Meta Quest, where it is a window in the room. It
	 * is false on iOS and the web.
	 */
	isHeadset: startProps().isHeadset === true,
	/** Whether the desktop host has registered this Lynx native element. */
	hasDesktopElement(tag: string): boolean {
		return props.desktopElements?.includes(tag) ?? false;
	},
	/** Which desktop system the app runs on, when it runs on one. */
	desktopOs: startProps().desktopOs,
	get scrollbarAutoHide(): boolean | undefined {
		subscribe();
		return props.scrollbarAutoHide;
	},
	/** How far the status bar, the notch and the home line reach into the page, in pixels. */
	get safeArea() {
		subscribe();
		return props.safeArea ?? { top: 0, right: 0, bottom: 0, left: 0 };
	},
	/**
	 * The size of the app's window in the pixels of CSS, which `@media (min-width: 640px)` asks for too.
	 * It changes when the phone turns, and when the user resizes the window or puts another app next to it.
	 */
	get window(): { readonly width: number; readonly height: number } {
		subscribe();
		const [width, height] = props.desktopViewport ?? [0, 0];
		return props.window ?? { width, height };
	},
	/** Whether the on-screen keyboard is open. The page ends above it. */
	get keyboard(): boolean {
		subscribe();
		return props.keyboard ?? false;
	},
	/**
	 * Whether the app is on the screen. It is `false` once the user goes to another app or to the home
	 * screen, or locks the phone. What covers only a part, such as the phone's question for a permission,
	 * leaves it `true`. On the website it is whether the tab shows. A background task has no screen, so
	 * there it is `false`.
	 */
	get isActive(): boolean {
		subscribe();
		return isActive();
	},
};

/**
 * Calls the listener each time `device.isActive` changes, for code outside of components. Gives the
 * function that stops it.
 */
export function onActiveChange(listener: (isActive: boolean) => void): () => void {
	// One function can listen twice, and each has its own end.
	const own = (isActive: boolean) => listener(isActive);
	activeListeners.add(own);
	return () => {
		activeListeners.delete(own);
	};
}

export const theme = {
	/** The accent color the person chose for the system, as `#rrggbb`, where the host knows it. */
	get accentColor(): string | undefined {
		subscribe();
		return props.accentColor;
	},
	/** The colors in use. */
	get current(): ColorScheme {
		subscribe();
		return props.colorScheme ?? "light";
	},
	/** What the user chose. `system` follows the phone. Setting it is remembered. */
	get choice(): ColorSchemeChoice {
		subscribe();
		return props.colorSchemeChoice ?? "system";
	},
	set choice(choice: ColorSchemeChoice) {
		props.colorSchemeChoice = choice;
		void call("phone", "setColorScheme", choice);
		update?.();
	},
};

/** Opens an address in the app that handles it, such as the browser or the mail app. */
export const openUrl = (url: string): Promise<boolean> =>
	call("phone", "openUrl", url) as Promise<boolean>;

/**
 * Opens this app's page in the phone's settings, where the user can give a permission that the phone
 * no longer asks for. Gives true when the user is back in the app, and false if it did not open.
 */
export const openSettings = async (): Promise<boolean> =>
	(await call("phone", "openSettings")) === true;
