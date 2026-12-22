const radii = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl"];

/**
 * A class for each color and radius of `src/theme.json`. The playground makes CSS with it too.
 * @param {{ light: Record<string, string> }} theme
 */
export const themeOf = (theme) => ({
	extend: {
		colors: Object.fromEntries(Object.keys(theme.light).map((name) => [name, `var(--${name})`])),
		borderRadius: {
			DEFAULT: "var(--radius-xs)",
			...Object.fromEntries(radii.slice(1).map((name) => [name, `var(--radius-${name})`])),
		},
	},
});
