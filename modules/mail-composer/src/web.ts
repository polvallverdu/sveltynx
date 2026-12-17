/// <reference lib="dom" />
import {
	type MailClient,
	type MailComposerOptions,
	type MailComposerResult,
	MailComposerStatus,
} from "./types.js";

export * from "./types.js";

export function getClients(): MailClient[] {
	return [];
}

const join = (value?: string[] | string) =>
	value ? (Array.isArray(value) ? value : [value]).join(",") : null;

/** Opens the mail app of the computer with a `mailto:` address. The browser says nothing of what happens next. */
export async function composeAsync(options: MailComposerOptions): Promise<MailComposerResult> {
	if (typeof window === "undefined") return { status: MailComposerStatus.CANCELLED };
	const url = new URL(`mailto:${join(options.recipients) ?? ""}`);
	const fields = {
		cc: options.ccRecipients,
		bcc: options.bccRecipients,
		subject: options.subject,
		body: options.body,
	};
	for (const [key, value] of Object.entries(fields)) {
		if (value != null) url.searchParams.append(key, `${value}`);
	}
	// A space is %20 in an address like this, and a plus that is left is a space.
	url.search = url.searchParams.toString().replace(/\+/g, "%20");
	window.open(url.toString());
	return { status: MailComposerStatus.UNDETERMINED };
}

export async function isAvailableAsync(): Promise<boolean> {
	return typeof window !== "undefined";
}
