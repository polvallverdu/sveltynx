/** How bright a color such as `#fafafa` is, from 0 to 1, as WCAG counts it. */
function brightness(color) {
	const parts = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(color)?.slice(1);
	if (!parts) return 0;
	const [red, green, blue] = parts.map((part) => {
		const value = Number.parseInt(part, 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * The color of a switch that is on, for iOS. Its knob is always white, which is not there to see on a
 * `primary` that is nearly white, as in many a dark theme.
 */
export const behindKnob = (colors) =>
	brightness(colors.primary) > 0.8 ? colors["muted-foreground"] : colors.primary;
