import { CryptoError } from "./error.js";
import { CryptoDigestAlgorithm, CryptoEncoding } from "./types.js";

export function checkDigest(algorithm: unknown, data: unknown, encoding: unknown): void {
	checkAlgorithm(algorithm);
	if (typeof data !== "string") {
		throw new CryptoError("ERR_CRYPTO", "digestStringAsync takes a string");
	}
	checkOneOf(encoding, CryptoEncoding, "encoding");
}
export const checkAlgorithm = (algorithm: unknown) =>
	checkOneOf(algorithm, CryptoDigestAlgorithm, "algorithm");

function checkOneOf(value: unknown, all: Record<string, string>, what: string): void {
	const values = Object.values(all);
	if (values.includes(value as string)) return;
	throw new CryptoError(
		"ERR_CRYPTO",
		`"${value}" is not an ${what}. There are ${values.join(", ")}`,
	);
}

/** Makes an array for so many random bytes. */
export function arrayFor(count: number): Uint8Array<ArrayBuffer> {
	const whole = Math.floor(count);
	if (typeof count !== "number" || !(whole >= 0 && whole <= 1024)) {
		throw new TypeError(`The number of random bytes is from 0 to 1024, not ${count}`);
	}
	return new Uint8Array(whole);
}

export const bytesOf = (data: ArrayBuffer | ArrayBufferView): Uint8Array<ArrayBuffer> =>
	(data instanceof ArrayBuffer
		? new Uint8Array(data)
		: new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) as Uint8Array<ArrayBuffer>;
