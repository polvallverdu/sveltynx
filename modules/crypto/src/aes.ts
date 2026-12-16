// Adapted from expo-crypto (Copyright 2015-present 650 Industries, Inc., MIT). See NOTICE.
import { CryptoError } from "./error.js";
import {
	type AESDecryptOptions,
	type AESEncryptOptions,
	AESKeySize,
	type AESSealedDataConfig,
	type ArrayBufferDecryptOptions,
	type Base64DecryptOptions,
	type BinaryInput,
	type GCMTagByteLength,
} from "./types.js";

declare const crypto: { getRandomValues(bytes: Uint8Array): Uint8Array };
declare function atob(text: string): string;
declare function btoa(text: string): string;

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

const toHex = (bytes: Uint8Array) =>
	Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function fromHex(text: string): Uint8Array {
	const digits = text.replace(/^0x/i, "");
	if (digits.length % 2 || /[^\da-f]/i.test(digits)) {
		throw new CryptoError("ERR_INVALID_KEY", "The key is not hexadecimal");
	}
	return Uint8Array.from({ length: digits.length / 2 }, (_, at) =>
		Number.parseInt(digits.slice(at * 2, at * 2 + 2), 16),
	);
}

function toBase64(bytes: Uint8Array): string {
	const parts: string[] = [];
	for (let at = 0; at < bytes.length; at += 4096) {
		parts.push(String.fromCharCode(...bytes.subarray(at, at + 4096)));
	}
	return btoa(parts.join(""));
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

function bytesOf(input: BinaryInput): Uint8Array {
	if (typeof input === "string") return fromBase64(input);
	return input instanceof ArrayBuffer ? new Uint8Array(input) : input;
}

type Format = "bytes" | "base64";
const format = (bytes: Uint8Array, format: Format | undefined) =>
	format === "base64" ? toBase64(bytes) : bytes.slice();

function join(...parts: Uint8Array[]): Uint8Array {
	const whole = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
	let at = 0;
	for (const part of parts) {
		whole.set(part, at);
		at += part.length;
	}
	return whole;
}

/** Make one with `generate` or `import`. */
export class AESEncryptionKey {
	readonly #bytes: Uint8Array;

	private constructor(bytes: Uint8Array) {
		if (!(bytes.length * 8 in AESKeySize)) {
			throw new CryptoError(
				"ERR_INVALID_KEY",
				`An AES key has 16, 24 or 32 bytes, not ${bytes.length}`,
			);
		}
		this.#bytes = bytes;
	}

	static async generate(size: AESKeySize = AESKeySize.AES256): Promise<AESEncryptionKey> {
		return new AESEncryptionKey(crypto.getRandomValues(new Uint8Array(size / 8)));
	}
	static async import(bytes: Uint8Array): Promise<AESEncryptionKey>;
	static async import(text: string, encoding: "hex" | "base64"): Promise<AESEncryptionKey>;
	static async import(
		input: Uint8Array | string,
		encoding?: "hex" | "base64",
	): Promise<AESEncryptionKey> {
		if (typeof input !== "string") return new AESEncryptionKey(input.slice());
		if (!encoding) {
			throw new CryptoError("ERR_INVALID_KEY", 'A key in a string needs "hex" or "base64"');
		}
		return new AESEncryptionKey(encoding === "hex" ? fromHex(input) : fromBase64(input));
	}

	get size(): AESKeySize {
		return this.#bytes.length * 8;
	}
	async bytes(): Promise<Uint8Array> {
		return this.#bytes.slice();
	}
	async encoded(encoding: "hex" | "base64"): Promise<string> {
		return encoding === "hex" ? toHex(this.#bytes) : toBase64(this.#bytes);
	}
}

/** What `aesEncryptAsync` makes: the nonce, the encrypted data, and the tag, one after the other. */
export class AESSealedData {
	readonly #bytes: Uint8Array;
	/** The bytes of the nonce. */
	readonly ivSize: number;
	readonly tagSize: GCMTagByteLength;

	private constructor(bytes: Uint8Array, { ivLength, tagLength }: AESSealedDataConfig) {
		if (bytes.length < ivLength + tagLength) {
			throw new CryptoError(
				"ERR_INVALID_SEALED_DATA_CONFIG",
				`${bytes.length} bytes are too few for a nonce of ${ivLength} and a tag of ${tagLength}`,
			);
		}
		this.#bytes = bytes;
		this.ivSize = ivLength;
		this.tagSize = tagLength;
	}

	static fromCombined(
		combined: BinaryInput,
		config: AESSealedDataConfig = { ivLength: IV_LENGTH, tagLength: TAG_LENGTH },
	): AESSealedData {
		return new AESSealedData(bytesOf(combined).slice(), config);
	}
	/** The tag is given by itself, or is the end of the encrypted data and has so many bytes. */
	static fromParts(iv: BinaryInput, ciphertext: BinaryInput, tag: BinaryInput): AESSealedData;
	static fromParts(
		iv: BinaryInput,
		ciphertextWithTag: BinaryInput,
		tagLength?: GCMTagByteLength,
	): AESSealedData;
	static fromParts(
		iv: BinaryInput,
		ciphertext: BinaryInput,
		tag: BinaryInput | GCMTagByteLength = TAG_LENGTH,
	): AESSealedData {
		const nonce = bytesOf(iv);
		const own = typeof tag === "number" ? new Uint8Array(0) : bytesOf(tag);
		return new AESSealedData(join(nonce, bytesOf(ciphertext), own), {
			ivLength: nonce.length,
			tagLength: typeof tag === "number" ? tag : (own.length as GCMTagByteLength),
		});
	}

	get combinedSize(): number {
		return this.#bytes.length;
	}

	iv(encoding?: "bytes"): Promise<Uint8Array>;
	iv(encoding: "base64"): Promise<string>;
	async iv(encoding?: Format): Promise<Uint8Array | string> {
		return format(this.#bytes.subarray(0, this.ivSize), encoding);
	}
	tag(encoding?: "bytes"): Promise<Uint8Array>;
	tag(encoding: "base64"): Promise<string>;
	async tag(encoding?: Format): Promise<Uint8Array | string> {
		return format(this.#bytes.subarray(this.#bytes.length - this.tagSize), encoding);
	}
	combined(encoding?: "bytes"): Promise<Uint8Array>;
	combined(encoding: "base64"): Promise<string>;
	async combined(encoding?: Format): Promise<Uint8Array | string> {
		return format(this.#bytes, encoding);
	}
	ciphertext(options: { includeTag?: boolean; encoding: "base64" }): Promise<string>;
	ciphertext(options?: { includeTag?: boolean; encoding?: "bytes" }): Promise<Uint8Array>;
	async ciphertext({
		includeTag = false,
		encoding,
	}: {
		includeTag?: boolean;
		encoding?: Format;
	} = {}): Promise<Uint8Array | string> {
		const end = this.#bytes.length - (includeTag ? 0 : this.tagSize);
		return format(this.#bytes.subarray(this.ivSize, end), encoding);
	}
}

/** AES-GCM as the phone or the browser has it. The encrypted data has its tag at the end. */
type Cipher = (
	key: Uint8Array,
	iv: Uint8Array,
	data: Uint8Array,
	tagLength: number,
	additionalData: Uint8Array | undefined,
) => Promise<Uint8Array>;

export const sealWith =
	(seal: Cipher) =>
	async (
		plaintext: BinaryInput,
		key: AESEncryptionKey,
		{
			nonce = { length: IV_LENGTH },
			tagLength = TAG_LENGTH,
			additionalData,
		}: AESEncryptOptions = {},
	): Promise<AESSealedData> => {
		const iv =
			"bytes" in nonce
				? bytesOf(nonce.bytes)
				: crypto.getRandomValues(new Uint8Array(nonce.length));
		const more = additionalData === undefined ? undefined : bytesOf(additionalData);
		const data = await seal(await key.bytes(), iv, bytesOf(plaintext), tagLength, more);
		const made = data.length - bytesOf(plaintext).length;
		return AESSealedData.fromParts(iv, data, made as GCMTagByteLength);
	};

export interface Decrypt {
	(sealed: AESSealedData, key: AESEncryptionKey, options: Base64DecryptOptions): Promise<string>;
	(
		sealed: AESSealedData,
		key: AESEncryptionKey,
		options?: ArrayBufferDecryptOptions,
	): Promise<Uint8Array>;
	(
		sealed: AESSealedData,
		key: AESEncryptionKey,
		options?: AESDecryptOptions,
	): Promise<string | Uint8Array>;
}

export const openWith = (open: Cipher) =>
	(async (sealed, key, { additionalData, output }: AESDecryptOptions = {}) => {
		const data = await open(
			await key.bytes(),
			await sealed.iv(),
			await sealed.ciphertext({ includeTag: true }),
			sealed.tagSize,
			additionalData === undefined ? undefined : bytesOf(additionalData),
		);
		return output === "base64" ? toBase64(data) : data;
	}) as Decrypt;
