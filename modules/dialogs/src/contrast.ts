/** How bright `rgb(255, 203, 5)` is, from 0 to 1. Nothing for a color the browser writes another way. */
function brightness(color: string): number | undefined {
	const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)?.slice(1);
	if (!parts) return undefined;
	const [red = 0, green = 0, blue = 0] = parts.map((part) => {
		const value = Number(part) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Whether words in one color are lost on the other, as with a yellow app's buttons on white. */
export function isHardToRead(text: string, background: string): boolean {
	const [a, b] = [brightness(text), brightness(background)];
	if (a === undefined || b === undefined) return false;
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 3;
}
