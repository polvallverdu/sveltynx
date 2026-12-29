/**
 * What the app around the page tells it: the phone's edges, its colors, the link that opened it.
 * `SveltynxActivity.kt` sends these.
 */
export interface ShellProps {
	platform: string;
	/** Native modules supplied by the desktop host. */
	desktopModules?: string[];
	/** The host registered a bridge for synchronous native calls. */
	desktopSync?: boolean;
	/** Which desktop system the host runs on. */
	desktopOs?: "macos" | "windows" | "linux";
	/** Values the desktop host knows before the page starts, for synchronous zero-argument getters. */
	desktopConstants?: Record<string, Record<string, unknown>>;
	/** Native control tags registered by the desktop host. */
	desktopElements?: string[];
	/** The window content size in logical pixels. */
	desktopViewport?: [width: number, height: number];
	scrollbarAutoHide?: boolean;
	/** The accent color the person chose for the system, as `#rrggbb`. Desktop hosts send it. */
	accentColor?: string;
	/** Android TV or Google TV. It does not change while the app runs. */
	isTV?: boolean;
	/** A headset, Android XR or Meta Quest. It does not change while the app runs. */
	isHeadset?: boolean;
	/** The language tag that `Intl` takes when it is given none. */
	locale: string;
	safeArea: { top: number; right: number; bottom: number; left: number };
	/** The app's window in the units of CSS, with what the keyboard covers. */
	window: { width: number; height: number };
	/** Whether `<native-tabs>` is there: iPadOS places its bar itself. */
	hasSystemTabs?: boolean;
	/** Whether the on-screen keyboard is open. */
	keyboard: boolean;
	/** Whether the app is on the screen. Always false in the engine of background tasks. */
	isActive: boolean;
	colorScheme: "light" | "dark";
	colorSchemeChoice: "light" | "dark" | "system";
	storage: Record<string, string>;
	/** The website that answers `load` and `fetch`. */
	server: string;
	/** The screens that were open before a reload, and the link that opened the app. */
	history: string | null;
	link: string | null;
	openedLink: string;
	openedAt: string;
}

declare const lynx:
	| { __globalProps?: Partial<ShellProps>; reportError?(error: unknown): void }
	| undefined;

/** Shows an error the way one that nobody caught is shown: in the log and, in development, on screen. */
export function reportError(error: unknown): void {
	console.error(error instanceof Error ? `${error.message}\n${error.stack}` : error);
	if (typeof lynx !== "undefined") lynx?.reportError?.(error);
}

declare const console: { error(...values: unknown[]): void };

export const startProps = (): Partial<ShellProps> =>
	(typeof lynx === "undefined" ? undefined : lynx?.__globalProps) ?? {};

const listeners = new Set<(props: Partial<ShellProps>) => void>();

export function onShellProps(listener: (props: Partial<ShellProps>) => void): void {
	listeners.add(listener);
}

/** The engine calls it when the app has news. */
export function updateGlobalProps(props: Partial<ShellProps>): void {
	for (const listener of listeners) listener(props);
}

/** The classes of the page: the colors, and what kind of device it is. */
export function pageClasses(shell: Partial<ShellProps>): string {
	const { colorScheme = "light", platform, desktopOs } = shell;
	const os = desktopOs ?? "macos";
	const classes: string[] = [colorScheme];
	if (platform === "desktop") classes.push("desktop", os, `${os}-${colorScheme}`);
	if (shell.isTV) classes.push("tv");
	if (shell.isHeadset) classes.push("headset");
	return classes.join(" ");
}
