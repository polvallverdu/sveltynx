/** Where the picker points to on iPad or macOS. It defaults to the center. */
export interface Anchor {
	x?: number;
	y?: number;
	width?: number;
	height?: number;
}

export interface SharingOptions {
	/** What the file is, such as `image/png`. Its name tells without this. */
	mimeType?: string;
	/** iOS and macOS: the Uniform Type Identifier, such as `public.png`. It comes before `mimeType`. */
	UTI?: string;
	/** Android and the web: the title. New versions of Android do not show it. */
	dialogTitle?: string;
	/** iPad and macOS. */
	anchor?: Anchor;
}

export interface ShareContent {
	message?: string;
	/** A link, or the `file://` address of a file. */
	url?: string;
	title?: string;
}

export interface ShareOptions {
	/** Android: the title of the sheet. */
	dialogTitle?: string;
	/** What an email has as its subject. */
	subject?: string;
	/** iOS: what not to offer, such as `com.apple.UIKit.activity.Print`. */
	excludedActivityTypes?: string[];
	/** iPad and macOS. */
	anchor?: Anchor;
}

export interface ShareAction {
	action: typeof sharedAction | typeof dismissedAction;
	/** The activity identifier on iOS or the service title on macOS. */
	activityType?: string | null;
}

export const sharedAction = "sharedAction";
export const dismissedAction = "dismissedAction";

export function checkContent({ message, url }: ShareContent): void {
	if (!message && !url) throw new TypeError("Share.share needs a message or a url");
}

/** What was shared with the app. `url` is a link shared as text. */
export type ShareType = "text" | "url" | "audio" | "image" | "video" | "file";

/** What the shared thing turned out to be, once read. */
export type ContentType = "text" | "audio" | "image" | "video" | "file" | "website";

/** Something another app shared with this one: the text, or the address of the file. */
export interface SharePayload {
	value: string;
	shareType: ShareType;
	mimeType?: string;
}

export type BaseResolvedSharePayload = SharePayload & {
	/** A copy of the file that the app can read, or where a link leads. */
	contentUri: string | null;
	contentType: ContentType | null;
	contentMimeType: string | null;
	originalName: string | null;
	contentSize: number | null;
};

export type UriBasedResolvedSharePayload = BaseResolvedSharePayload & {
	contentType: "audio" | "file" | "video" | "image" | "website";
	contentUri: string;
};

export type TextBasedResolvedSharePayload = BaseResolvedSharePayload & {
	contentType?: "text";
};

export type ResolvedSharePayload = UriBasedResolvedSharePayload | TextBasedResolvedSharePayload;
