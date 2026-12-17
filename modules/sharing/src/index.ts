import { nativeModule } from "sveltynx/module";
import {
	checkContent,
	dismissedAction,
	type ShareAction,
	type ShareContent,
	type ShareOptions,
	type SharingOptions,
	sharedAction,
} from "./types.js";

export type {
	Anchor,
	ShareAction,
	ShareContent,
	ShareOptions,
	SharingOptions,
} from "./types.js";

const sharing = nativeModule("Sharing");

export const isAvailableAsync = async (): Promise<boolean> => sharing.isAvailable;

/** Opens the share sheet for a `file://` address, and waits until it is closed. */
export async function shareAsync(url: string, options: SharingOptions = {}): Promise<void> {
	await sharing.callAsync("share", { ...options, anchor: { ...options.anchor }, file: url });
}

/** React Native's `Share`, for text and links. */
export const Share = {
	/**
	 * Opens the share sheet. Android says `sharedAction` as soon as it is open, as it does not tell
	 * what the user does in it.
	 */
	async share(content: ShareContent, options: ShareOptions = {}): Promise<ShareAction> {
		checkContent(content);
		const { message, url, title } = content;
		const isFile = /^(file|content):/.test(url ?? "");
		const { done, activityType } = await sharing.callAsync<{
			done: boolean;
			activityType: string | null;
		}>("shareText", {
			...options,
			anchor: { ...options.anchor },
			message,
			title,
			[isFile ? "file" : "url"]: url,
		});
		return done ? { action: sharedAction, activityType } : { action: dismissedAction };
	},
	sharedAction,
	dismissedAction,
} as const;
