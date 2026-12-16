import { nativeModule, type Subscription } from "sveltynx/module";
import {
	bare,
	type ClipboardEvent,
	type ClipboardImage,
	type GetImageOptions,
	type GetStringOptions,
	type SetImageOptions,
	type SetStringOptions,
	StringFormat,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export type {
	ClipboardEvent,
	ClipboardImage,
	GetImageOptions,
	GetStringOptions,
	SetImageOptions,
	SetStringOptions,
} from "./types.js";
export { ContentType, StringFormat } from "./types.js";

const clipboard = nativeModule("Clipboard");

/** The text that was copied, or an empty one. iOS may ask the user whether the app can paste. */
export const getStringAsync = (options: GetStringOptions = {}): Promise<string> =>
	clipboard.callAsync("getString", options.preferredFormat ?? StringFormat.PLAIN_TEXT);

export const setStringAsync = async (
	text: string,
	{ inputFormat = StringFormat.PLAIN_TEXT, android, ios }: SetStringOptions = {},
): Promise<boolean> => {
	await clipboard.callAsync("setString", text, inputFormat, {
		...android,
		...ios,
		expiresAt: ios?.expiresAt?.getTime(),
	});
	return true;
};

/** Whether there is text. Unlike reading it, the user does not notice. */
export const hasStringAsync = (): Promise<boolean> => clipboard.callAsync("hasString");

/** iOS only, as in Expo. Android keeps links as text. */
export const getUrlAsync = (): Promise<string | null> => clipboard.callAsync("getUrl");
/** iOS only, as in Expo. Android keeps links as text. */
export const setUrlAsync = (url: string): Promise<void> => clipboard.callAsync("setUrl", url);
/** iOS only, as in Expo. Android keeps links as text. */
export const hasUrlAsync = (): Promise<boolean> => clipboard.callAsync("hasUrl");

/** The picture that was copied, or `null`. */
export const getImageAsync = (options: GetImageOptions): Promise<ClipboardImage | null> =>
	clipboard.callAsync("getImage", options.format, options.jpegQuality ?? 1);

/** Copies a picture, given in Base64. */
export const setImageAsync = (image: string, { android }: SetImageOptions = {}): Promise<void> =>
	clipboard.callAsync("setImage", bare(image), { ...android });

export const hasImageAsync = (): Promise<boolean> => clipboard.callAsync("hasImage");

/** Tells when something was copied, in this app or, while this one is open, in another. */
export const addClipboardListener = (listener: (event: ClipboardEvent) => void): Subscription =>
	clipboard.on("change", listener);
export const removeClipboardListener = (subscription: Subscription): void => subscription.remove();
