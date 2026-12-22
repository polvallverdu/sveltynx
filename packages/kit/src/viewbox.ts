/** The width and the height of a `viewBox`, as SVG writes it: `"0 0 100 40"`. It starts at `0 0`. */
export function gridOf(viewBox: string): [width: number, height: number] {
	const [x, y, width, height] = viewBox
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	if (x !== 0 || y !== 0 || !width || !height || width < 0 || height < 0) {
		throw new Error(`The viewBox of a <Shape> is "0 0 <width> <height>", not "${viewBox}"`);
	}
	return [width, height];
}
