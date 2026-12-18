import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";
import type { SecureStoreOptions } from "./types.js";

export * from "./types.js";

const store = nativeModule("SecureStore");

function check(key: string, value?: unknown): void {
	if (!/^[\w.-]+$/.test(key)) {
		throw new Error('A key can have letters, numbers, ".", "-" and "_", and needs one of them');
	}
	if (value !== undefined && typeof value !== "string") {
		throw new Error("The secure store keeps strings. Use JSON.stringify for anything else");
	}
}

const plain = (options: SecureStoreOptions) => ({ ...options });

/** Reads a value. It is `null` if there is none, or if the user changed the fingerprints. */
export async function getItemAsync(
	key: string,
	options: SecureStoreOptions = {},
): Promise<string | null> {
	check(key);
	return store.callAsync("get", key, plain(options));
}

export async function setItemAsync(
	key: string,
	value: string,
	options: SecureStoreOptions = {},
): Promise<void> {
	check(key, value ?? null);
	await store.callAsync("set", key, value, plain(options));
}

export async function deleteItemAsync(
	key: string,
	options: SecureStoreOptions = {},
): Promise<void> {
	check(key);
	if (device.platform === "desktop") await store.callAsync("delete", key, plain(options));
	else store.call("delete", key, plain(options));
}

/** Reads a value at once. One with `requireAuthentication` needs `getItemAsync` on Android. */
export function getItem(key: string, options: SecureStoreOptions = {}): string | null {
	check(key);
	return store.call("get", key, plain(options));
}

export function setItem(key: string, value: string, options: SecureStoreOptions = {}): void {
	check(key, value ?? null);
	store.call("set", key, value, plain(options));
}

export const isAvailableAsync = async (): Promise<boolean> => store.isAvailable;

/** Whether `requireAuthentication` can work: the phone has a fingerprint or a face set up. */
export const canUseBiometricAuthentication = (): boolean => store.call("canUseBiometrics");
