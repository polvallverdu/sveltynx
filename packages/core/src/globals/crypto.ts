import { nativeModule } from "../module.js";
import { DOMException } from "./dom-exception.js";

const native = nativeModule("WebCrypto");

/** The most that `getRandomValues` gives at once, on the web too. */
const MOST = 65536;

const INTEGERS = /^(Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32|BigInt64|BigUint64)Array$/;
const HASHES = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

const bytesOf = (data: unknown): Uint8Array => {
	if (data instanceof ArrayBuffer) return new Uint8Array(data);
	if (ArrayBuffer.isView(data)) {
		return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	}
	throw new TypeError("The data has to be an ArrayBuffer, or a view of one");
};

class SubtleCrypto {
	async digest(
		algorithm: string | { name: string },
		data: ArrayBuffer | ArrayBufferView,
	): Promise<ArrayBuffer> {
		const name = String(typeof algorithm === "object" ? algorithm.name : algorithm).toUpperCase();
		if (!HASHES.includes(name)) {
			throw new DOMException(`"${name}" is not one of ${HASHES.join(", ")}`, "NotSupportedError");
		}
		const hash = await native.callAsync<Uint8Array<ArrayBuffer>>("digest", name, bytesOf(data));
		return hash.buffer;
	}
}
// A library that finds no function may take a weaker way without a word, so each says what is wrong.
for (const name of [
	"encrypt",
	"decrypt",
	"sign",
	"verify",
	"generateKey",
	"deriveKey",
	"deriveBits",
	"importKey",
	"exportKey",
	"wrapKey",
	"unwrapKey",
]) {
	Object.defineProperty(SubtleCrypto.prototype, name, {
		value: async () => {
			throw new DOMException(
				`crypto.subtle.${name} does not work on the phone. Only digest does. @sveltynx/crypto has AES`,
				"NotSupportedError",
			);
		},
	});
}

export const crypto = {
	subtle: new SubtleCrypto(),
	getRandomValues<View extends ArrayBufferView>(view: View): View {
		const type = Object.prototype.toString.call(view).slice(8, -1);
		if (!INTEGERS.test(type)) {
			throw new DOMException(
				`getRandomValues fills typed arrays of integers, not ${type}`,
				"TypeMismatchError",
			);
		}
		if (view.byteLength > MOST) {
			throw new DOMException(
				`getRandomValues gives at most ${MOST} bytes at once, and not ${view.byteLength}`,
				"QuotaExceededError",
			);
		}
		if (view.byteLength) bytesOf(view).set(native.call<Uint8Array>("random", view.byteLength));
		return view;
	},
	randomUUID: (): string => native.call("uuid"),
};

// Some packages look it up by name, as in `Reflect.get(globalThis, "crypto")`, which the build
// cannot see. It would put this file in the place of a plain `globalThis.crypto`.
Object.defineProperty(globalThis, "crypto", { value: crypto, configurable: true, writable: true });
