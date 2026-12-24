/**
 * A photo without what the camera wrote into it: where it was taken, when, and with what. The app
 * sends none of that, but anyone can send a file, and "Hide the start and the end" has to hold.
 */

const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
/** How it has to be turned is worth keeping: without it, many photos would lie on their side. */
const ORIENTATION = 0x0112;

const isWord = (bytes: Uint8Array, at: number, word: string) =>
	[...word].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));

/** Whether a photo needs this part to look right. All others go, as they may say anything. */
function isPicture(marker: number, bytes: Uint8Array, at: number): boolean {
	if (marker === 0xe0) return isWord(bytes, at, "JFIF\0");
	if (marker === 0xe2) return isWord(bytes, at, "ICC_PROFILE\0");
	if (marker === 0xee) return isWord(bytes, at, "Adobe");
	// Its size, its tables and its scans. What is above are notes of apps, and comments.
	return marker >= 0xc0 && marker < 0xe0;
}

/** From 1, upright, to 8. */
function orientationOf(part: Uint8Array): number {
	if (part.length < 14 || !isWord(part, 0, "Exif\0\0")) return 1;
	const view = new DataView(part.buffer, part.byteOffset + 6, part.byteLength - 6);
	const isLittle = view.getUint16(0) === 0x4949;
	const table = view.getUint32(4, isLittle);
	if (table + 2 > view.byteLength) return 1;
	const entries = view.getUint16(table, isLittle);
	for (let index = 0; index < entries; index++) {
		const entry = table + 2 + index * 12;
		if (entry + 12 > view.byteLength) return 1;
		if (view.getUint16(entry, isLittle) !== ORIENTATION) continue;
		const value = view.getUint16(entry + 8, isLittle);
		return value >= 1 && value <= 8 ? value : 1;
	}
	return 1;
}

/** An Exif part that says how to turn the photo, and nothing else. */
const turned = (orientation: number) =>
	// biome-ignore format: one line for each thing it says
	new Uint8Array([
		0xff, 0xe1, 0, 34,
		0x45, 0x78, 0x69, 0x66, 0, 0,
		0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
		0, 1,
		ORIENTATION >> 8, ORIENTATION & 0xff, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0,
		0, 0, 0, 0,
	]);

/** Where the picture's own bytes from `at` end: at the next marker. */
function skipScan(bytes: Uint8Array, at: number): number {
	for (let next = bytes.indexOf(0xff, at); next >= 0; next = bytes.indexOf(0xff, next + 1)) {
		const after = bytes[next + 1];
		// 0xff itself is written as 0xff 0x00. The other ones mark a place to go on from.
		if (after === undefined) return -1;
		if (after !== 0 && after !== 0xff && !(after >= 0xd0 && after <= 0xd7)) return next;
	}
	return -1;
}

/**
 * The parts of the photo that draw it. Phones hide more after its end, such as a film or a second
 * photo with its own place, and that goes too. Undefined if it is no JPEG, or one with a side longer
 * than `longest` pixels, which would fill the memory of whoever looks at it.
 */
export function cleanJpeg(bytes: Uint8Array, longest: number): Uint8Array | undefined {
	if (bytes[0] !== 0xff || bytes[1] !== START) return undefined;
	const kept: Uint8Array[] = [];
	let orientation = 1;
	let hasSize = false;
	let hasScan = false;
	for (let at = 2; at + 1 < bytes.length; ) {
		if (bytes[at] !== 0xff) return undefined;
		const marker = bytes[at + 1] ?? 0;
		if (marker === 0xff) {
			at++;
			continue;
		}
		if (marker === END) {
			if (!hasSize || !hasScan) return undefined;
			const parts = [
				new Uint8Array([0xff, START]),
				...(orientation === 1 ? [] : [turned(orientation)]),
				...kept,
				new Uint8Array([0xff, END]),
			];
			const clean = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
			let to = 0;
			for (const part of parts) {
				clean.set(part, to);
				to += part.length;
			}
			return clean;
		}
		const size = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
		let end = at + 2 + size;
		if (size < 2 || end > bytes.length) return undefined;
		// The kinds of picture, without the tables that have their numbers in between.
		if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
			const height = ((bytes[at + 5] ?? 0) << 8) | (bytes[at + 6] ?? 0);
			const width = ((bytes[at + 7] ?? 0) << 8) | (bytes[at + 8] ?? 0);
			if (!height || !width || Math.max(height, width) > longest) return undefined;
			hasSize = true;
		}
		if (marker === 0xe1 && orientation === 1) {
			orientation = orientationOf(bytes.subarray(at + 4, end));
		}
		if (marker === SCAN) {
			hasScan = true;
			end = skipScan(bytes, end);
			if (end < 0) return undefined;
		}
		if (isPicture(marker, bytes, at + 4)) kept.push(bytes.subarray(at, end));
		at = end;
	}
	return undefined;
}
