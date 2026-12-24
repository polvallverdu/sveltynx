/** The size of a photo whose longer side has at most `most` pixels. It never grows. */
export function sizeWithin(
	width: number,
	height: number,
	most: number | undefined,
): { width: number; height: number } {
	const scale = most && most > 0 ? Math.min(1, most / Math.max(width, height)) : 1;
	return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
