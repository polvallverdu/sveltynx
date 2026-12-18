import { NativeError } from "sveltynx/module";

export type AlternateAppIcons = string;

/** A website's icon is in its manifest, which the browser installs once. */
export const supportsAlternateIcons = false;

const unavailable = (name: string) =>
	new NativeError("ERR_UNAVAILABLE", `AlternateAppIcons.${name} is not available in a browser`);

export async function setAlternateAppIcon(_name: AlternateAppIcons | null): Promise<string | null> {
	throw unavailable("setAlternateAppIcon");
}

export function getAppIconName(): AlternateAppIcons | null {
	throw unavailable("getAppIconName");
}

export async function resetAppIcon(): Promise<void> {
	await setAlternateAppIcon(null);
}
