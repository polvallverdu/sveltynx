export type MailClient = {
	/** The name of the app. */
	label: string;
	/** On Android. */
	packageName?: string;
	/** On macOS. */
	bundleIdentifier?: string;
	/** On iOS. */
	url?: string;
};

export type MailComposerOptions = {
	/** The addresses it goes to. */
	recipients?: string[];
	ccRecipients?: string[];
	bccRecipients?: string[];
	subject?: string;
	body?: string;
	/** Whether the body is HTML. Supported on iOS and macOS. */
	isHtml?: boolean;
	/** `file://` addresses of files in the app's own folders. */
	attachments?: string[];
};

export type MailComposerResult = {
	status: MailComposerStatus;
};

export enum MailComposerStatus {
	UNDETERMINED = "undetermined",
	SENT = "sent",
	SAVED = "saved",
	CANCELLED = "cancelled",
}
