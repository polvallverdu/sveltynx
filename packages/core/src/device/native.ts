import { createSubscriber } from "svelte/reactivity";
import { call } from "../bridge.js";
import { onShellProps, type ShellProps, startProps } from "../shell.js";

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
onShellProps((fresh) => {
	Object.assign(props, fresh);
	update?.();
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
};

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
