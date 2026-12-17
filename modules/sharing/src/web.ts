/// <reference lib="dom" />
import { NativeError } from "sveltynx/module";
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

const hasSheet = () => typeof navigator !== "undefined" && "share" in navigator;

function open(data: ShareData): Promise<void> {
	if (hasSheet()) return navigator.share(data);
	throw new NativeError(
		"ERR_UNAVAILABLE",
		"This browser has no share sheet, or needs https for it",
	);
}

export const isAvailableAsync = async (): Promise<boolean> => hasSheet();

/** Shares a link, as in Expo. A browser has no files with an address to share. */
export async function shareAsync(url: string, options: SharingOptions = {}): Promise<void> {
	await open({ url, ...(options.dialogTitle && { title: options.dialogTitle }) });
}

export const Share = {
	async share(content: ShareContent, options: ShareOptions = {}): Promise<ShareAction> {
		checkContent(content);
		const { message, url, title = options.dialogTitle } = content;
		try {
			await open({
				...(message && { text: message }),
				...(url && { url }),
				...(title && { title }),
			});
			return { action: sharedAction };
		} catch (error) {
			if ((error as Error).name === "AbortError") return { action: dismissedAction };
			throw error;
		}
	},
	sharedAction,
	dismissedAction,
} as const;
