import { nativeModule } from "sveltynx/module";
import { IncomingShareBase } from "./incoming.js";
import {
	checkContent,
	dismissedAction,
	type ResolvedSharePayload,
	type ShareAction,
	type ShareContent,
	type ShareOptions,
	type SharePayload,
	type SharingOptions,
	sharedAction,
} from "./types.js";

export type {
	Anchor,
	BaseResolvedSharePayload,
	ContentType,
	ResolvedSharePayload,
	ShareAction,
	ShareContent,
	ShareOptions,
	SharePayload,
	ShareType,
	SharingOptions,
	TextBasedResolvedSharePayload,
	UriBasedResolvedSharePayload,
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

/**
 * What another app shared with this one, which `sharing` in sveltynx.config.js allows. Empty
 * otherwise. Experimental in Expo too.
 */
export const getSharedPayloads = (): SharePayload[] => sharing.call("sharedPayloads");

/** The same, read: each file is copied to the cache, and each link is asked what it leads to. */
export const getResolvedSharedPayloadsAsync = (): Promise<ResolvedSharePayload[]> =>
	sharing.callAsync("resolvedSharedPayloads");

/** Forgets what was shared, and deletes the copies of its files. */
export const clearSharedPayloads = (): void => {
	sharing.call("clearSharedPayloads");
};

/** What another app shared, which updates when another share comes. Expo's `useIncomingShare`. */
export class IncomingShare extends IncomingShareBase {
	constructor() {
		super({
			getSharedPayloads,
			getResolvedSharedPayloadsAsync,
			clearSharedPayloads,
			addShareListener: (listener) => sharing.on("share", listener),
		});
	}
}
