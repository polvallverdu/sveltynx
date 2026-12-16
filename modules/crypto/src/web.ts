import { openWith, sealWith } from "./aes.js";
import { arrayFor, bytesOf, checkAlgorithm, checkDigest } from "./check.js";
import { CryptoError } from "./error.js";
import {
	type CryptoDigestAlgorithm,
	type CryptoDigestOptions,
	CryptoEncoding,
	type Digest,
} from "./types.js";

export { AESEncryptionKey, AESSealedData } from "./aes.js";
export * from "./types.js";

interface Subtle {
	digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
	importKey(way: "raw", key: Uint8Array, name: string, canRead: boolean, uses: string[]): unknown;
	encrypt(how: object, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
	decrypt(how: object, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
}
declare const crypto: {
	getRandomValues<View extends ArrayBufferView>(view: View): View;
	randomUUID(): string;
	subtle?: Subtle;
};
declare class TextEncoder {
	encode(text: string): Uint8Array;
}
declare function btoa(text: string): string;

function subtle(): Subtle {
	if (crypto.subtle) return crypto.subtle;
	throw new CryptoError(
		"ERR_CRYPTO_UNAVAILABLE",
		"Browsers have crypto.subtle only on https: and on localhost",
	);
}

export async function digestStringAsync(
	algorithm: CryptoDigestAlgorithm,
	data: string,
	options: CryptoDigestOptions = { encoding: CryptoEncoding.HEX },
): Promise<Digest> {
	checkDigest(algorithm, data, options.encoding);
	const hash = [...new Uint8Array(await digest(algorithm, new TextEncoder().encode(data)))];
	return options.encoding === CryptoEncoding.BASE64
		? btoa(String.fromCharCode(...hash))
		: hash.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function digest(
	algorithm: CryptoDigestAlgorithm,
	data: ArrayBuffer | ArrayBufferView,
): Promise<ArrayBuffer> {
	checkAlgorithm(algorithm);
	return subtle().digest(algorithm, bytesOf(data));
}

export function getRandomBytes(byteCount: number): Uint8Array {
	return crypto.getRandomValues(arrayFor(byteCount));
}

export async function getRandomBytesAsync(byteCount: number): Promise<Uint8Array> {
	return getRandomBytes(byteCount);
}

export function getRandomValues<View extends ArrayBufferView>(typedArray: View): View {
	return crypto.getRandomValues(typedArray);
}

export function randomUUID(): string {
	return crypto.randomUUID();
}

const run =
	(way: "encrypt" | "decrypt"): Parameters<typeof sealWith>[0] =>
	async (key, iv, data, tagLength, additionalData) => {
		const how = {
			name: "AES-GCM",
			iv,
			tagLength: tagLength * 8,
			// Some browsers take `undefined` for a wrong value.
			...(additionalData && { additionalData }),
		};
		const imported = await subtle().importKey("raw", key, "AES-GCM", false, [way]);
		return new Uint8Array(await subtle()[way](how, imported, data));
	};

export const aesEncryptAsync = sealWith(run("encrypt"));
export const aesDecryptAsync = openWith(run("decrypt"));
