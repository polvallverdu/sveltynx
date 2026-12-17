/** UTF-8 only, which is what the web sends. */
export class TextEncoder {
	readonly encoding = "utf-8";
	encode(text = ""): Uint8Array {
		const bytes = new Uint8Array(text.length * 3);
		return bytes.slice(0, this.encodeInto(text, bytes).written);
	}

	/** Fills the bytes with as many whole letters as fit. `read` counts as `text.length` does. */
	encodeInto(text: string, bytes: Uint8Array): { read: number; written: number } {
		let read = 0;
		let written = 0;
		while (read < text.length) {
			let code = text.codePointAt(read) as number;
			const units = code > 0xffff ? 2 : 1;
			if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
			const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
			if (written + size > bytes.length) break;
			if (size === 1) bytes[written++] = code;
			else {
				bytes[written++] = ((0xf00 >> size) & 0xff) | (code >> (6 * (size - 1)));
				for (let left = size - 2; left >= 0; left--) {
					bytes[written++] = 0x80 | ((code >> (6 * left)) & 63);
				}
			}
			read += units;
		}
		return { read, written };
	}
}

export class TextDecoder {
	readonly encoding = "utf-8";
	readonly fatal: boolean;
	readonly ignoreBOM: boolean;
	/** The start of a letter whose other bytes come with the next piece. */
	#rest: number[] = [];
	#isStart = true;

	constructor(label = "utf-8", options: { fatal?: boolean; ignoreBOM?: boolean } = {}) {
		if (!/^\s*(unicode-1-1-)?utf-?8\s*$/i.test(label)) {
			throw new RangeError(`"${label}" is not supported on the phone`);
		}
		this.fatal = options.fatal ?? false;
		this.ignoreBOM = options.ignoreBOM ?? false;
	}

	decode(input?: ArrayBuffer | ArrayBufferView, { stream = false } = {}): string {
		let bytes = !input
			? new Uint8Array(0)
			: ArrayBuffer.isView(input)
				? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
				: new Uint8Array(input);
		if (this.#rest.length) {
			const whole = new Uint8Array(this.#rest.length + bytes.length);
			whole.set(this.#rest);
			whole.set(bytes, this.#rest.length);
			bytes = whole;
			this.#rest = [];
		}
		// In pieces, as the engine copies a string each time something is added to it.
		const parts: string[] = [];
		let units: number[] = [];
		let at = 0;
		while (at < bytes.length) {
			const { code, size } = read(bytes, at);
			if (code === CUT && stream) {
				this.#rest = [...bytes.subarray(at)];
				break;
			}
			if (code < 0 && this.fatal) {
				this.#isStart = true;
				throw new TypeError("The bytes are not UTF-8");
			}
			at += size;
			if (code < 0) units.push(0xfffd);
			else if (code < 0x10000) units.push(code);
			else units.push(0xd7c0 + (code >> 10), 0xdc00 | (code & 0x3ff));
			if (units.length > 4096) {
				parts.push(String.fromCharCode(...units));
				units = [];
			}
		}
		parts.push(String.fromCharCode(...units));
		let text = parts.join("");
		if (this.#isStart && !this.ignoreBOM && text.charCodeAt(0) === 0xfeff) text = text.slice(1);
		// What was a start stays one until a letter came.
		this.#isStart = !stream || (this.#isStart && at === 0);
		return text;
	}
}

const WRONG = -1;
const CUT = -2;

/** The letter at a place, or `WRONG`, or `CUT` if the bytes end inside it. */
function read(bytes: Uint8Array, at: number): { code: number; size: number } {
	const first = bytes[at] as number;
	if (first < 0x80) return { code: first, size: 1 };
	if (first < 0xc2 || first > 0xf4) return { code: WRONG, size: 1 };
	const length = first < 0xe0 ? 2 : first < 0xf0 ? 3 : 4;
	let code = first & (0x7f >> length);
	for (let size = 1; size < length; size++) {
		const next = bytes[at + size];
		if (next === undefined) return { code: CUT, size };
		// The second byte also rules out long ways to write a letter, and halves of one.
		const low = size > 1 ? 0x80 : first === 0xe0 ? 0xa0 : first === 0xf0 ? 0x90 : 0x80;
		const high = size > 1 ? 0xbf : first === 0xed ? 0x9f : first === 0xf4 ? 0x8f : 0xbf;
		if (next < low || next > high) return { code: WRONG, size };
		code = (code << 6) | (next & 63);
	}
	return { code, size: length };
}
