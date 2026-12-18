import { device, theme } from "sveltynx/device";

/**
 * How the components of `@sveltynx/kit/ui` look on Android. `native` is Material 3. `glass` is after
 * iOS: translucent surfaces that blur the page behind them, a centered title, round buttons that
 * grow under the finger and a tab bar that floats.
 */
export const controls = $state({
	/** Whether the copied-in components use the platform's own controls. See components.ts. */
	native: true,
	style: "native",
	/** The color of the page, which the bars fade into. Without it, white or black. */
	background: undefined,
	/** The color of what is chosen or prominent. */
	accent: undefined,
});

/** Whether to draw glass in place of Material. */
export function isGlass() {
	return device.platform === "android" && controls.style === "glass";
}

function channels(color) {
	const hex = /^#([0-9a-f]{6})/i.exec(color ?? "")?.[1];
	if (!hex) return undefined;
	return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}

/** How glass moves: it overshoots where it is going and comes back, as something soft would. */
export const motion = {
	spring: "cubic-bezier(0.3, 1.6, 0.5, 1)",
	soft: "cubic-bezier(0.25, 1.25, 0.45, 1)",
	out: "cubic-bezier(0.2, 0.8, 0.2, 1)",
};

/** The colors of glass, light or dark. */
export function glass() {
	const dark = theme.current === "dark";
	const [red, green, blue] = channels(controls.background) ?? (dark ? [0, 0, 0] : [255, 255, 255]);
	const [r, g, b] = channels(controls.accent) ?? (dark ? [10, 132, 255] : [0, 122, 255]);
	return {
		tint: dark ? "rgba(58, 58, 60, 0.5)" : "rgba(255, 255, 255, 0.58)",
		edge: dark ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.8)",
		shadow: dark ? "0 8px 24px rgba(0, 0, 0, 0.4)" : "0 8px 24px rgba(0, 0, 0, 0.12)",
		/** Glass under a finger catches more light. */
		lit: dark ? "rgba(120, 120, 128, 0.62)" : "rgba(255, 255, 255, 0.9)",
		text: dark ? "#ffffff" : "#111111",
		muted: dark ? "rgba(235, 235, 245, 0.62)" : "rgba(60, 60, 67, 0.62)",
		chosen: dark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.07)",
		accent: `rgb(${r}, ${g}, ${b})`,
		prominent: `rgba(${r}, ${g}, ${b}, 0.86)`,
		prominentLit: `rgb(${Math.min(255, r + 40)}, ${Math.min(255, g + 40)}, ${Math.min(255, b + 40)})`,
		destructive: dark ? "#ff453a" : "#ff3b30",
		/** The page's color, as see-through as `alpha` says. */
		page: (alpha) => `rgba(${red}, ${green}, ${blue}, ${alpha})`,
	};
}
