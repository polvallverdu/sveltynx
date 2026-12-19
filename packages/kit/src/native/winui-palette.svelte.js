import { theme } from "sveltynx/device";

/** The Fluent colors the page draws with beside WinUI's controls. */
export function fluentColors() {
	const dark = theme.current === "dark";
	return {
		// Mica shows through the window; layers and cards sit on it.
		window: dark ? "#202020" : "#f3f3f3",
		layer: dark ? "rgba(58, 58, 58, 0.3)" : "rgba(255, 255, 255, 0.5)",
		card: dark ? "rgba(255, 255, 255, 0.0512)" : "rgba(255, 255, 255, 0.7)",
		cardBorder: dark ? "rgba(0, 0, 0, 0.1)" : "rgba(0, 0, 0, 0.0578)",
		flyout: dark ? "#2c2c2c" : "#f9f9f9",
		flyoutBorder: dark ? "rgba(0, 0, 0, 0.2)" : "rgba(0, 0, 0, 0.0578)",
		divider: dark ? "rgba(255, 255, 255, 0.0837)" : "rgba(0, 0, 0, 0.0803)",
		text: dark ? "#ffffff" : "#000000e4",
		secondary: dark ? "#ffffffc5" : "#0000009e",
		subtle: dark ? "rgba(255, 255, 255, 0.0605)" : "rgba(0, 0, 0, 0.0373)",
		accent: dark ? "#60cdff" : "#005fb8",
		shadow: dark ? "rgba(0, 0, 0, 0.26)" : "rgba(0, 0, 0, 0.14)",
	};
}
