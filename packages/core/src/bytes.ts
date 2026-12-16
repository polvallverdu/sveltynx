const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALUES = new Uint8Array(128);
for (let at = 0; at < LETTERS.length; at++) VALUES[LETTERS.charCodeAt(at)] = at;

/** Two letters for each 12 bits, which takes half the time of one for each 6. */
let pairs: string[] | undefined;

/** Bytes as base64, which is how they get to the phone's side and back. */
export function toBase64(bytes: Uint8Array): string {
	pairs ??= Array.from(
		{ length: 4096 },
		(_, at) => LETTERS.charAt(at >> 6) + LETTERS.charAt(at & 63),
	);
	const parts: string[] = [];
	const whole = bytes.length - (bytes.length % 3);
	// In pieces, as the engine copies a string each time something is added to it.
	for (let start = 0; start < whole; start += 3072) {
		const end = Math.min(start + 3072, whole);
		let part = "";
		for (let at = start; at < end; at += 3) {
			const high = ((bytes[at] as number) << 4) | ((bytes[at + 1] as number) >> 4);
			const low = (((bytes[at + 1] as number) & 15) << 8) | (bytes[at + 2] as number);
			part += (pairs[high] as string) + (pairs[low] as string);
		}
		parts.push(part);
	}
	if (whole < bytes.length) {
		const all = ((bytes[whole] as number) << 16) | ((bytes[whole + 1] ?? 0) << 8);
		const isLong = whole + 1 < bytes.length;
		parts.push(`${pairs[all >> 12]}${isLong ? LETTERS.charAt((all >> 6) & 63) : "="}=`);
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
