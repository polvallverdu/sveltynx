/** Where the sheet points to on an iPad. Without it, it is in the middle. */
export interface Anchor {
	x?: number;
	y?: number;
	width?: number;
	height?: number;
}

export interface SharingOptions {
	/** What the file is, such as `image/png`. Its name tells without this. */
	mimeType?: string;
	/** iOS: the same as a Uniform Type Identifier, such as `public.png`. It comes before `mimeType`. */
	UTI?: string;
	/** Android and the web: the title. New versions of Android do not show it. */
	dialogTitle?: string;
	/** iPad only. */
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
	/** iPad only. */
	anchor?: Anchor;
}

export interface ShareAction {
	action: typeof sharedAction | typeof dismissedAction;
	/** iOS: which app or action the user chose. */
	activityType?: string | null;
}

export const sharedAction = "sharedAction";
export const dismissedAction = "dismissedAction";

export function checkContent({ message, url }: ShareContent): void {
	if (!message && !url) throw new TypeError("Share.share needs a message or a url");
}
