/**
 * The width and the height of a `viewBox`, as SVG writes it: `"0 0 100 40"`. It starts at `0 0`. Either one
 * can be 0, as in SVG, and then there is nothing to draw: a chart that measures itself has no width while
 * something around it is hidden.
 */
export function gridOf(viewBox: string): [width: number, height: number] {
	const [x, y, width = NaN, height = NaN] = viewBox
		.trim()
		.split(/[\s,]+/)
		.map((number) => Number(number || NaN));
	if (x !== 0 || y !== 0 || !(width >= 0) || !(height >= 0)) {
		throw new Error(`The viewBox of a <Shape> is "0 0 <width> <height>", not "${viewBox}"`);
	}
	return [width, height];
}
