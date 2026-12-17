import type { BarcodeScanningResult, BarcodeType, Point } from "./types.js";

/** How long a code has to be out of sight to count as a new one, in milliseconds. */
const GONE = 1000;

/** Tells whether a code just came into sight. The phones have the same in Kotlin and Swift. */
export class Sightings {
	readonly #seen = new Map<string, number>();

	isNew({ type, data }: { type: string; data: string }, now: number): boolean {
		for (const [key, last] of this.#seen) if (now - last > GONE) this.#seen.delete(key);
		const key = `${type} ${data}`;
		const isNew = !this.#seen.has(key);
		this.#seen.set(key, now);
		return isNew;
	}
}

/** A UPC-A code is an EAN-13 one that starts with a zero, and readers differ in what they call it. */
export function nameCode(
	type: BarcodeType,
	data: string,
	wanted: readonly BarcodeType[],
): { type: BarcodeType; data: string } | null {
	if (type === "ean13" && data.length === 13 && data.startsWith("0") && wanted.includes("upc_a")) {
		return { type: "upc_a", data: data.slice(1) };
	}
	if (type === "upc_a" && !wanted.includes("upc_a")) {
		return wanted.includes("ean13") ? { type: "ean13", data: data.padStart(13, "0") } : null;
	}
	// Readers know codes of this kind with any even number of digits.
	if (type === "itf14" && data.length !== 14) return null;
	return wanted.includes(type) ? { type, data } : null;
}

export const around = (points: readonly Point[]): BarcodeScanningResult["bounds"] => {
	const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
	const origin = points.length ? { x: Math.min(...xs), y: Math.min(...ys) } : { x: 0, y: 0 };
	const size = points.length
		? { width: Math.max(...xs) - origin.x, height: Math.max(...ys) - origin.y }
		: { width: 0, height: 0 };
	return { origin, size };
};

interface Size {
	width: number;
	height: number;
}

/** Where a point of the camera's picture is in a view that the picture fills. */
export function place(point: Point, picture: Size, view: Size, isMirrored: boolean): Point {
	const scale = Math.max(view.width / picture.width, view.height / picture.height);
	const x = (point.x - picture.width / 2) * scale;
	return {
		x: view.width / 2 + (isMirrored ? -x : x),
		y: view.height / 2 + (point.y - picture.height / 2) * scale,
	};
}

/** Nobody sees what a filled view cuts off, so it is not read either. */
export function isInside({ origin, size }: BarcodeScanningResult["bounds"], view: Size): boolean {
	const x = origin.x + size.width / 2;
	const y = origin.y + size.height / 2;
	return x >= 0 && y >= 0 && x <= view.width && y <= view.height;
}
