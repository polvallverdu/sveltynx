/** UTF-8 only, which is what the web sends. */
export class TextEncoder {
	readonly encoding = "utf-8";
	encode(text = ""): Uint8Array {
		const bytes: number[] = [];
		for (const char of text) {
			let code = char.codePointAt(0) as number;
			if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
			if (code < 0x80) bytes.push(code);
			else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
			else if (code < 0x10000) {
				bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
			} else {
				bytes.push(
					0xf0 | (code >> 18),
					0x80 | ((code >> 12) & 63),
					0x80 | ((code >> 6) & 63),
					0x80 | (code & 63),
				);
			}
		}
		return new Uint8Array(bytes);
	}
}

export class TextDecoder {
	readonly encoding = "utf-8";
	constructor(label = "utf-8") {
		if (!/^utf-?8$/i.test(label)) throw new RangeError(`"${label}" is not supported on the phone`);
	}
	decode(input?: ArrayBuffer | ArrayBufferView): string {
		if (!input) return "";
		const bytes = ArrayBuffer.isView(input)
			? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
			: new Uint8Array(input);
		let text = "";
		for (let at = 0; at < bytes.length; ) {
			const first = bytes[at++] as number;
			const extra =
				first < 0x80
					? 0
					: first >> 5 === 6
						? 1
						: first >> 4 === 14
							? 2
							: first >> 3 === 30
								? 3
								: -1;
			if (extra < 0) {
				text += "�";
				continue;
			}
			let code = extra === 0 ? first : first & (0x3f >> extra);
			let read = 0;
			while (read < extra && ((bytes[at] as number) & 0xc0) === 0x80) {
				code = (code << 6) | ((bytes[at++] as number) & 63);
				read++;
			}
			text += read === extra ? String.fromCodePoint(code) : "�";
		}
		return text.replace(/^﻿/, "");
	}
}
