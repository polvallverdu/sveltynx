const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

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

/** The 12 bits of each two letters, which takes half the time of one letter at a time. */
let values: Uint16Array | undefined;

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	let table = values;
	if (!table) {
		values = table = new Uint16Array(1 << 14);
		for (let at = 0; at < 4096; at++) {
			table[(LETTERS.charCodeAt(at >> 6) << 7) | LETTERS.charCodeAt(at & 63)] = at;
		}
	}
	let length = text.length;
	while (length > 0 && text.charCodeAt(length - 1) === 61) length--;
	const bytes = new Uint8Array((length * 3) >> 2);
	const whole = bytes.length - (bytes.length % 3);
	let from = 0;
	let to = 0;
	while (to < whole) {
		const high = table[(text.charCodeAt(from) << 7) | text.charCodeAt(from + 1)] as number;
		const low = table[(text.charCodeAt(from + 2) << 7) | text.charCodeAt(from + 3)] as number;
		bytes[to++] = high >> 4;
		bytes[to++] = (high << 4) | (low >> 8);
		bytes[to++] = low;
		from += 4;
	}
	if (to < bytes.length) {
		const high = table[(text.charCodeAt(from) << 7) | text.charCodeAt(from + 1)] as number;
		bytes[to++] = high >> 4;
		// Of three letters, the third has the rest of the second byte.
		if (to < bytes.length) {
			bytes[to] = (high << 4) | ((table[(text.charCodeAt(from + 2) << 7) | 65] as number) >> 8);
		}
	}
	return bytes;
}
