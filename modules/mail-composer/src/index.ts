import { nativeModule } from "sveltynx/module";
import type { MailClient, MailComposerOptions, MailComposerResult } from "./types.js";

export * from "./types.js";

const mail = nativeModule("MailComposer");

/** The apps that can write an email. Only on Android: iOS and the browser give an empty list. */
export function getClients(): MailClient[] {
	return mail.call("getClients");
}

/**
 * Opens the mail app with the email filled in. Android cannot tell whether it was sent, so the
 * answer is `sent` when the person comes back, as in Expo.
 */
export async function composeAsync(options: MailComposerOptions): Promise<MailComposerResult> {
	return mail.callAsync("composeAsync", options);
}

/** Whether the phone has an app to write an email. */
export async function isAvailableAsync(): Promise<boolean> {
	return mail.callAsync("isAvailable");
}
