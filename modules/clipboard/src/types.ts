/** What the clipboard can hold. Only iOS tells links from text. */
export const ContentType = {
	PLAIN_TEXT: "plain-text",
	HTML: "html",
	IMAGE: "image",
	URL: "url",
} as const;
export type ContentType = (typeof ContentType)[keyof typeof ContentType];

export const StringFormat = { PLAIN_TEXT: "plainText", HTML: "html" } as const;
export type StringFormat = (typeof StringFormat)[keyof typeof StringFormat];

export interface GetStringOptions {
	/** Plain text without this. */
	preferredFormat?: StringFormat;
}

export interface SensitiveOptions {
	/** Android 13 and later do not show what was copied. For passwords and the like. */
	isSensitive?: boolean;
}

export interface SetStringOptions {
	/** What the text is. With HTML, other apps get its plain text too. */
	inputFormat?: StringFormat;
	android?: SensitiveOptions;
	ios?: {
		/** Keeps it from the user's other devices. */
		localOnly?: boolean;
		/** When iOS forgets it. */
		expiresAt?: Date;
	};
}

export interface GetImageOptions {
	format: "png" | "jpeg";
	/** From 0 to 1, which is the best and what it is without this. */
	jpegQuality?: number;
}

export interface SetImageOptions {
	android?: SensitiveOptions;
}

export interface ClipboardImage {
	/** A `data:image/png;base64,` or `data:image/jpeg;base64,` address, for an `<image>`. */
	data: string;
	size: { width: number; height: number };
}

export interface ClipboardEvent {
	contentTypes: ContentType[];
}

/** Other apps want the picture alone, without `data:image/png;base64,`. */
export const bare = (image: string): string => image.replace(/^data:[^,]*,/, "");
