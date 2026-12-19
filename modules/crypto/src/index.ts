import { nativeModule } from "sveltynx/module";
import { openWith, sealWith } from "./aes.js";
import { arrayFor, bytesOf, checkAlgorithm, checkDigest } from "./check.js";
import { secureRandomBytes } from "./random.js";
import {
	type CryptoDigestAlgorithm,
	type CryptoDigestOptions,
	CryptoEncoding,
	type Digest,
} from "./types.js";

export { AESEncryptionKey, AESSealedData } from "./aes.js";
export * from "./types.js";

// The build adds the phone's, which every app has.
declare const crypto: {
	getRandomValues<View extends ArrayBufferView>(view: View): View;
	randomUUID(): string;
};

const native = nativeModule("Crypto");

/** The hash of a text, as a text. */
export async function digestStringAsync(
	algorithm: CryptoDigestAlgorithm,
	data: string,
	options: CryptoDigestOptions = { encoding: CryptoEncoding.HEX },
): Promise<Digest> {
	checkDigest(algorithm, data, options.encoding);
	return native.callAsync("digestString", algorithm, data, options.encoding);
}

/** The hash of bytes, as bytes. */
export async function digest(
	algorithm: CryptoDigestAlgorithm,
	data: ArrayBuffer | ArrayBufferView,
): Promise<ArrayBuffer> {
	checkAlgorithm(algorithm);
	return (await native.callAsync<Uint8Array<ArrayBuffer>>("digest", algorithm, bytesOf(data)))
		.buffer;
}

/** From 0 to 1024 random bytes. */
export function getRandomBytes(byteCount: number): Uint8Array {
	return crypto.getRandomValues(arrayFor(byteCount));
}

export async function getRandomBytesAsync(byteCount: number): Promise<Uint8Array> {
	return secureRandomBytes(arrayFor(byteCount).byteLength);
}

/** Fills an array of integers, of at most 65536 bytes, and gives it back. */
export function getRandomValues<View extends ArrayBufferView>(typedArray: View): View {
	return crypto.getRandomValues(typedArray);
}

export function randomUUID(): string {
	return crypto.randomUUID();
}

/** Encrypts with AES-GCM. A string has to be base64. */
export const aesEncryptAsync = sealWith((...args) => native.callAsync("seal", ...args));

/** Fails if the key is another one, or if somebody changed the data. */
export const aesDecryptAsync = openWith((...args) => native.callAsync("open", ...args));
