import { nativeModule } from "sveltynx/module";

/** The name of an icon of `alternateAppIcons` in `sveltynx.config.js`. */
export type AlternateAppIcons = string;

const icons = nativeModule("AlternateAppIcons");

/** Whether the phone can change the app's icon. Android always can; iOS can on an iPhone and iPad. */
export const supportsAlternateIcons: boolean =
	icons.isAvailable && icons.call<boolean>("supportsAlternateIcons");

/**
 * Puts on the icon of that name, or the app's own with `null`, and gives its name back. iOS tells the
 * user in an alert. On Android the launcher may take a few seconds, and some close the app.
 */
export async function setAlternateAppIcon(name: AlternateAppIcons | null): Promise<string | null> {
	return icons.callAsync<string | null>("setAlternateAppIcon", name);
}

/** The name of the icon that is on, or `null` for the app's own. */
export function getAppIconName(): AlternateAppIcons | null {
	return icons.call<string | null>("getAppIconName");
}

/** Puts the app's own icon back. */
export async function resetAppIcon(): Promise<void> {
	await setAlternateAppIcon(null);
}
