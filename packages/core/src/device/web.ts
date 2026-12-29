import { createSubscriber } from "svelte/reactivity";
import type { ColorScheme, ColorSchemeChoice } from "./native.js";

export type { ColorScheme, ColorSchemeChoice } from "./native.js";

/** The parts of a browser this file uses. None of it exists while a page renders on the server. */
interface Browser {
	matchMedia(query: string): {
		matches: boolean;
		addEventListener(type: "change", listener: () => void): void;
		removeEventListener(type: "change", listener: () => void): void;
	};
	document: {
		documentElement: {
			classList: { toggle(name: string, on: boolean): void };
		};
		readonly visibilityState: "visible" | "hidden";
		addEventListener(type: "visibilitychange", listener: () => void): void;
		removeEventListener(type: "visibilitychange", listener: () => void): void;
	};
	localStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
	open(url: string, target: string): unknown;
	readonly innerWidth: number;
	readonly innerHeight: number;
	addEventListener(type: "resize", listener: () => void): void;
	removeEventListener(type: "resize", listener: () => void): void;
}
const browser = (globalThis as { document?: unknown }).document
	? (globalThis as unknown as Browser)
	: undefined;
const KEY = "sveltynx:color-scheme";

const dark = browser?.matchMedia("(prefers-color-scheme: dark)");
let choice = (browser?.localStorage.getItem(KEY) ?? "system") as ColorSchemeChoice;
let update: (() => void) | undefined;

function apply(): void {
	browser?.document.documentElement.classList.toggle("dark", current() === "dark");
	update?.();
}
const current = (): ColorScheme =>
	choice === "system" ? (dark?.matches ? "dark" : "light") : choice;

dark?.addEventListener("change", apply);
apply();

const subscribe = createSubscriber((changed) => {
	update = changed;
	return () => {
		update = undefined;
	};
});

const subscribeToSize = createSubscriber((changed) => {
	browser?.addEventListener("resize", changed);
	return () => browser?.removeEventListener("resize", changed);
});

const isActive = () => browser?.document.visibilityState !== "hidden";

/** Calls the listener each time the tab shows or is hidden. Gives the function that stops it. */
export function onActiveChange(listener: (isActive: boolean) => void): () => void {
	const own = () => listener(isActive());
	browser?.document.addEventListener("visibilitychange", own);
	return () => browser?.document.removeEventListener("visibilitychange", own);
}
const subscribeToActive = createSubscriber((changed) => onActiveChange(changed));

export const device = {
	platform: "web" as "android" | "ios" | "web",
	/** A browser does not say that it is on a TV or a headset. */
	isTV: false as boolean,
	isHeadset: false as boolean,
	hasDesktopElement: (_tag: string): boolean => false,
	desktopOs: undefined as "macos" | "windows" | "linux" | undefined,
	scrollbarAutoHide: undefined,
	/** A browser keeps its page inside these, so CSS's `env()` is the one to use where it does not. */
	get safeArea() {
		return { top: 0, right: 0, bottom: 0, left: 0 };
	},
	/** The server does not know the size, so both numbers are 0 there. */
	get window(): { readonly width: number; readonly height: number } {
		subscribeToSize();
		return { width: browser?.innerWidth ?? 0, height: browser?.innerHeight ?? 0 };
	},
	keyboard: false as boolean,
	/** Whether the tab shows. The server takes it for one that does. */
	get isActive(): boolean {
		subscribeToActive();
		return isActive();
	},
};

export const theme = {
	accentColor: undefined as string | undefined,
	get current(): ColorScheme {
		subscribe();
		return current();
	},
	get choice(): ColorSchemeChoice {
		subscribe();
		return choice;
	},
	set choice(next: ColorSchemeChoice) {
		choice = next;
		browser?.localStorage.setItem(KEY, next);
		apply();
	},
};

export async function openUrl(url: string): Promise<boolean> {
	return browser?.open(url, "_blank") != null;
}

/** A page cannot open the browser's settings. */
export async function openSettings(): Promise<boolean> {
	return false;
}
