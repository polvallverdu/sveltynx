/** The ways to make a hash. */
export enum CryptoDigestAlgorithm {
	/** It is broken. Use it only for what asks for it. */
	SHA1 = "SHA-1",
	SHA256 = "SHA-256",
	SHA384 = "SHA-384",
	SHA512 = "SHA-512",
	/** Only on iOS. */
	MD2 = "MD2",
	/** Only on iOS. */
	MD4 = "MD4",
	/** Only on the phone. */
	MD5 = "MD5",
}

export enum CryptoEncoding {
	HEX = "hex",
	BASE64 = "base64",
}

export type CryptoDigestOptions = { encoding: CryptoEncoding };

export type Digest = string;

/** A string is read as base64. */
export type BinaryInput = string | Uint8Array | ArrayBuffer;

/** In bits. */
export enum AESKeySize {
	AES128 = 128,
	/** Browsers do not have it. */
	AES192 = 192,
	AES256 = 256,
}

/** The bytes of the tag that tells whether the data was changed. 16 is the one to use. */
export type GCMTagByteLength = 16 | 15 | 14 | 13 | 12 | 8 | 4;

export interface AESSealedDataConfig {
	/** The bytes of the nonce. */
	ivLength: number;
	tagLength: GCMTagByteLength;
}

export interface AESDecryptOptions {
	/** Without it the data comes as bytes. */
	output?: "bytes" | "base64";
	/** The same that the data was encrypted with. */
	additionalData?: BinaryInput;
}

export interface Base64DecryptOptions extends AESDecryptOptions {
	output: "base64";
}

export interface ArrayBufferDecryptOptions extends AESDecryptOptions {
	output?: "bytes";
}

/** The bytes of a nonce to make, or one that you have. The same key must never see one twice. */
export type GCMNonceParam = { length: number } | { bytes: BinaryInput };

export interface AESEncryptOptions {
	/** Without it, 12 random bytes. */
	nonce?: GCMNonceParam;
	/** iOS always makes 16. */
	tagLength?: GCMTagByteLength;
	/** It is not encrypted, but the data cannot be read without it. */
	additionalData?: BinaryInput;
}
