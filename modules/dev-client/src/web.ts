import type { ExpoDevMenuItem } from "./types.js";

export type * from "./types.js";

/** A website is never a development build. */
export function isDevelopmentBuild(): boolean {
	return false;
}

const unsupported = (name: string) =>
	new Error(`${name} is only in the development build of the app on a phone, not on the web`);

export function openMenu(): void {
	throw unsupported("openMenu");
}

export function hideMenu(): void {
	throw unsupported("hideMenu");
}

export function closeMenu(): void {
	throw unsupported("closeMenu");
}

export async function registerDevMenuItems(_items: ExpoDevMenuItem[]): Promise<void> {
	throw unsupported("registerDevMenuItems");
}
