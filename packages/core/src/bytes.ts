const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALUES = new Uint8Array(128);
for (let at = 0; at < LETTERS.length; at++) VALUES[LETTERS.charCodeAt(at)] = at;

/** Bytes as base64, which is how they get to the phone's side and back. */
export function toBase64(bytes: Uint8Array): string {
	const parts: string[] = [];
	// In pieces, as the engine copies a string each time something is added to it.
	for (let start = 0; start < bytes.length; start += 3072) {
		const end = Math.min(start + 3072, bytes.length);
		let part = "";
		for (let at = start; at < end; at += 3) {
			const all =
				((bytes[at] as number) << 16) | ((bytes[at + 1] ?? 0) << 8) | (bytes[at + 2] ?? 0);
			part += LETTERS.charAt(all >> 18) + LETTERS.charAt((all >> 12) & 63);
			part += at + 1 < end ? LETTERS.charAt((all >> 6) & 63) : "=";
			part += at + 2 < end ? LETTERS.charAt(all & 63) : "=";
		}
		parts.push(part);
	}
	return parts.join("");
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	let length = text.length;
	while (length > 0 && text.charCodeAt(length - 1) === 61) length--;
	const bytes = new Uint8Array((length * 3) >> 2);
	let to = 0;
	for (let at = 0; at < length; at += 4) {
		const all =
			((VALUES[text.charCodeAt(at)] as number) << 18) |
			((VALUES[text.charCodeAt(at + 1)] as number) << 12) |
			((at + 2 < length ? (VALUES[text.charCodeAt(at + 2)] as number) : 0) << 6) |
			(at + 3 < length ? (VALUES[text.charCodeAt(at + 3)] as number) : 0);
		bytes[to++] = all >> 16;
		if (to < bytes.length) bytes[to++] = (all >> 8) & 255;
		if (to < bytes.length) bytes[to++] = all & 255;
	}
	return bytes;
}
