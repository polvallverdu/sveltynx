import { device } from "sveltynx/device";
import { NativeError } from "sveltynx/module";

declare const lynx: unknown;

export const isPhone = typeof lynx !== "undefined";
export const isDesktop = isPhone && device.platform === "desktop";
export const isServer = (): boolean => !isPhone && typeof window === "undefined";

/** Anybody can read what is in an app or on a website, so a secret in there is none. */
export function refuseSecret(secret: unknown): void {
	if (secret === undefined || isServer()) return;
	throw new NativeError(
		"ERR_CLIENT_SECRET",
		"A client secret must stay on your server. Send the code to a +server.ts, and exchange it there",
	);
}
